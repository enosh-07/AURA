import React, { useState } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { useUIStore } from '../../stores/useUIStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { apiClient } from '../../services/apiClient';
import { queueManager } from '../../services/queueManager.service';
import {
  ListMusic,
  X,
  Trash2,
  ListPlus,
  Play,
  ArrowUp,
  ArrowDown,
  Music,
  Sparkles,
  Radio,
  Disc,
  Library,
  Flame,
} from 'lucide-react';

export const QueueDrawer: React.FC = () => {
  const isQueueDrawerOpen = useUIStore((state) => state.isQueueDrawerOpen);
  const setQueueDrawerOpen = useUIStore((state) => state.setQueueDrawerOpen);

  const currentTrack = useAudioStore((state) => state.currentTrack);
  const playbackContext = useAudioStore((state) => state.playbackContext);
  const userQueue = useAudioStore((state) => state.userQueue);
  const recommendationQueue = useAudioStore((state) => state.recommendationQueue);
  const queue = useAudioStore((state) => state.queue);
  const autoplay = useAudioStore((state) => state.autoplay);
  const setAutoplay = useAudioStore((state) => state.setAutoplay);
  const playOnce = useAudioStore((state) => state.playOnce);
  const togglePlayOnce = useAudioStore((state) => state.togglePlayOnce);

  const playTrack = useAudioStore((state) => state.playTrack);
  const addToQueue = useAudioStore((state) => state.addToQueue);
  const clearQueue = useAudioStore((state) => state.clearQueue);
  const isRadioActive = useAudioStore((state) => state.isRadioActive);
  const radioSeed = useAudioStore((state) => state.radioSeed);
  const isReplenishingRadio = useAudioStore((state) => state.isReplenishingRadio);
  const radioExhausted = useAudioStore((state) => state.radioExhausted);
  const stopRadio = useAudioStore((state) => state.stopRadio);

  const createPlaylist = useLibraryStore((state) => state.createPlaylist);
  const setActiveView = useUIStore((state) => state.setActiveView);

  const [isAddingSimilar, setIsAddingSimilar] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!isQueueDrawerOpen) return null;

  const handleSaveAsPlaylist = async () => {
    if (queue.length === 0) return;
    const pl = await createPlaylist(
      `Queue Snapshot - ${new Date().toLocaleDateString()}`,
      'Saved from current playing queue',
      queue.map((t) => t.id),
      undefined,
      queue
    );
    setActiveView('playlist', pl.id);
    setQueueDrawerOpen(false);
  };

  const handleAddSimilar = async () => {
    if (!currentTrack || isAddingSimilar) return;
    setIsAddingSimilar(true);
    try {
      const recs = await apiClient.getSimilarTracks(currentTrack.id, 4);
      const existingIds = new Set(queue.map((t) => t.id));
      const toAdd = recs.filter((t) => !existingIds.has(t.id));

      if (toAdd.length > 0) {
        toAdd.forEach((t) => addToQueue(t));
        setFeedback(`Added ${toAdd.length} acoustic matches`);
      } else {
        setFeedback('No new acoustic matches');
      }
      setTimeout(() => setFeedback(null), 2500);
    } catch {
      // Fallback
    } finally {
      setIsAddingSimilar(false);
    }
  };

  const contextLabel = (() => {
    if (!playbackContext) return 'Playback Queue';
    switch (playbackContext.type) {
      case 'radio':
        return `Radio • ${playbackContext.name || 'Continuous Mix'}`;
      case 'album':
        return `Album • ${playbackContext.name || 'Current Album'}`;
      case 'playlist':
        return `Playlist • ${playbackContext.name || 'Current Playlist'}`;
      case 'artist':
        return playbackContext.name?.startsWith('Artist Radio')
          ? playbackContext.name
          : `Artist Radio • ${playbackContext.name || currentTrack?.artist}`;
      case 'search':
        return `Search • ${playbackContext.name || 'Results'}`;
      case 'user_queue':
        return 'User Queue';
      case 'single':
      default:
        return currentTrack ? `Song • ${currentTrack.title}` : 'Playback Queue';
    }
  })();

  const contextIcon = (() => {
    if (!playbackContext) return <ListMusic className="w-4 h-4 text-aura-cyan" />;
    switch (playbackContext.type) {
      case 'radio':
        return <Radio className="w-4 h-4 text-aura-cyan animate-pulse" />;
      case 'album':
        return <Disc className="w-4 h-4 text-aura-cyan" />;
      case 'playlist':
        return <Library className="w-4 h-4 text-aura-violet" />;
      case 'artist':
        return <Radio className="w-4 h-4 text-amber-400" />;
      case 'search':
        return <Sparkles className="w-4 h-4 text-aura-cyan" />;
      default:
        return <Music className="w-4 h-4 text-aura-cyan" />;
    }
  })();

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm animate-in fade-in duration-200 select-none">
      <div
        className="w-full max-w-md h-full bg-[#100f12] border-l border-white/10 shadow-2xl flex flex-col animate-in slide-in-from-right duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 border-b border-white/10 bg-[#161419]/90 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-aura-cyan/10 border border-aura-cyan/30">
                {contextIcon}
              </div>
              <div>
                <h2 className="text-sm font-bold text-white tracking-tight">Up Next</h2>
                <span className="text-[11px] font-mono text-aura-muted">{queue.length} tracks in pipeline</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={handleAddSimilar}
                disabled={!currentTrack || isAddingSimilar}
                title="Add Harmonically Similar Tracks"
                className="p-2 rounded-xl bg-white/5 hover:bg-aura-cyan/20 text-aura-cyan transition-colors disabled:opacity-40"
              >
                <Sparkles className={`w-4 h-4 ${isAddingSimilar ? 'animate-spin' : ''}`} />
              </button>
              <button
                onClick={handleSaveAsPlaylist}
                title="Save Queue as Playlist"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-aura-muted hover:text-white transition-colors"
              >
                <ListPlus className="w-4 h-4" />
              </button>
              <button
                onClick={clearQueue}
                title="Clear Queues"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-aura-muted hover:text-red-400 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => setQueueDrawerOpen(false)}
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-aura-muted hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Context Badge, Play Once & Autoplay Bar */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5">
            <div className="flex items-center gap-1.5 truncate">
              <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/10 text-zinc-300 truncate max-w-[140px]">
                {contextLabel}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={togglePlayOnce}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-mono font-semibold transition-all shrink-0 ${
                  playOnce
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40 shadow-glow-amber/20'
                    : 'bg-white/5 text-zinc-500 border border-white/10 hover:text-zinc-300'
                }`}
                title="Play Once: Stop playback when current track finishes without advancing"
              >
                <Disc className="w-3 h-3" />
                <span>1-Play {playOnce ? 'ON' : 'OFF'}</span>
              </button>

              <button
                onClick={() => setAutoplay(!autoplay)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-mono font-semibold transition-all shrink-0 ${
                  autoplay
                    ? 'bg-aura-cyan/15 text-aura-cyan border border-aura-cyan/40 shadow-glow-cyan/20'
                    : 'bg-white/5 text-zinc-500 border border-white/10 hover:text-zinc-300'
                }`}
                title="Continuous Autoplay: Keeps playing with smart recommendations when your queue ends"
              >
                <Radio className={`w-3 h-3 ${autoplay ? 'animate-pulse' : ''}`} />
                <span>Autoplay {autoplay ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          </div>

          {/* Infinite Radio Active Status Banner */}
          {isRadioActive && (
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-aura-cyan/10 border border-aura-cyan/30 text-xs mt-1 animate-in fade-in duration-200">
              <div className="flex items-center gap-2 min-w-0">
                <Radio className={`w-4 h-4 text-aura-cyan shrink-0 ${isReplenishingRadio ? 'animate-spin' : 'animate-pulse'}`} />
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1.5 font-bold text-white truncate text-[11px]">
                    <span>Infinite Radio Active</span>
                    {isReplenishingRadio && (
                      <span className="text-[10px] font-mono text-aura-cyan flex items-center gap-1">
                        • Loading tracks...
                      </span>
                    )}
                    {radioExhausted && (
                      <span className="text-[10px] font-mono text-amber-400">
                        • Catalog limit reached
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-aura-muted truncate">
                    Seed: {radioSeed?.title || radioSeed?.artistName || radioSeed?.albumTitle || 'Current Track'}
                  </span>
                </div>
              </div>

              <button
                onClick={stopRadio}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-red-500/20 hover:text-red-300 text-white font-mono text-[10px] uppercase font-bold shrink-0 transition-colors border border-white/10"
                title="Stop radio and return to standard queue mode"
              >
                Stop Radio
              </button>
            </div>
          )}
        </div>

        {/* Feedback Alert */}
        {feedback && (
          <div className="mx-4 mt-3 px-3 py-1.5 rounded-xl bg-aura-cyan/20 border border-aura-cyan/40 text-aura-cyan text-xs font-semibold text-center animate-in fade-in duration-200">
            {feedback}
          </div>
        )}

        {/* Scrollable Queue Content */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 flex flex-col gap-5">
          {/* 1. NOW PLAYING */}
          {currentTrack && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] font-mono text-aura-cyan uppercase tracking-wider font-bold">
                <span className="flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-aura-cyan" />
                  <span>Now Playing</span>
                </span>
                <span className="text-[10px] text-aura-muted">Active Master</span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-2xl bg-aura-cyan/10 border border-aura-cyan/40 shadow-glow-cyan/10">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="relative w-11 h-11 rounded-xl overflow-hidden flex-shrink-0 bg-aura-surface border border-aura-cyan/30">
                    <img
                      src={currentTrack.artwork}
                      alt={currentTrack.title}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-aura-cyan/25 flex items-center justify-center">
                      <Music className="w-4 h-4 text-white animate-pulse" />
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-aura-cyan truncate">{currentTrack.title}</p>
                    <p className="text-xs text-zinc-400 truncate">{currentTrack.artist}</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. USER QUEUE (Play Next / Explicit additions) */}
          {userQueue.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] font-mono text-aura-violet uppercase tracking-wider font-bold">
                <span className="flex items-center gap-1.5">
                  <ListMusic className="w-3.5 h-3.5 text-aura-violet" />
                  <span>Up Next (Queued)</span>
                </span>
                <button
                  onClick={() => queueManager.clearUserQueue()}
                  className="text-[10px] text-zinc-500 hover:text-red-400 transition-colors"
                >
                  Clear Queued ({userQueue.length})
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                {userQueue.map((track, idx) => (
                  <div
                    key={`user-${track.id}-${idx}`}
                    className="group flex items-center justify-between p-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 transition-all"
                  >
                    <div
                      onClick={() => playTrack(track, undefined, { transitionReason: 'user_queue' })}
                      className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="w-8 h-8 rounded-lg overflow-hidden flex-shrink-0 bg-zinc-900 border border-white/10">
                        <img src={track.artwork} alt={track.title} className="w-full h-full object-cover" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-white truncate group-hover:text-aura-cyan transition-colors">
                          {track.title}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">{track.artist}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100">
                      {idx > 0 && (
                        <button
                          onClick={() => queueManager.reorderUserQueue(idx, idx - 1)}
                          title="Move Up"
                          className="p-1 text-zinc-500 hover:text-white transition-colors"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                      )}
                      {idx < userQueue.length - 1 && (
                        <button
                          onClick={() => queueManager.reorderUserQueue(idx, idx + 1)}
                          title="Move Down"
                          className="p-1 text-zinc-500 hover:text-white transition-colors"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        onClick={() => queueManager.removeFromUserQueue(idx)}
                        title="Remove"
                        className="p-1 text-zinc-500 hover:text-red-400 transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. CONTEXT & RECOMMENDATION UPCOMING QUEUE */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 uppercase tracking-wider font-bold">
              <span>
                {isRadioActive
                  ? 'Radio Recommendations'
                  : `Next from ${playbackContext?.type === 'album' ? 'Album' : playbackContext?.type === 'playlist' ? 'Playlist' : 'Continuation'}`}
              </span>
              <span className="text-[10px] text-zinc-500">
                {isRadioActive ? 'Infinite Discovery' : 'Auto-Sequenced'}
              </span>
            </div>

            {queue.filter((t) => t.id !== currentTrack?.id && !userQueue.some((u) => u.id === t.id)).length > 0 ? (
              <div className="flex flex-col gap-1.5">
                {queue
                  .filter((t) => t.id !== currentTrack?.id && !userQueue.some((u) => u.id === t.id))
                  .map((track, idx) => {
                    const isRecommendation = recommendationQueue.some((r) => r.id === track.id);
                    return (
                      <div
                        key={`ctx-${track.id}-${idx}`}
                        onClick={() => playTrack(track, queue)}
                        className="group flex items-center justify-between p-2 rounded-xl bg-white/[0.02] hover:bg-white/[0.06] border border-white/5 cursor-pointer transition-all"
                      >
                        <div className="flex items-center gap-2.5 flex-1 min-w-0">
                          <div className="w-8 h-8 rounded-lg overflow-hidden flex-shrink-0 bg-zinc-900 border border-white/10">
                            <img src={track.artwork} alt={track.title} className="w-full h-full object-cover" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-zinc-200 truncate group-hover:text-aura-cyan transition-colors">
                              {track.title}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">{track.artist}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          {isRadioActive ? (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-aura-cyan/15 border border-aura-cyan/30 text-aura-cyan flex items-center gap-1">
                              <Radio className="w-2.5 h-2.5" /> Radio
                            </span>
                          ) : isRecommendation ? (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300">
                              Autoplay
                            </span>
                          ) : (
                            <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
                              {idx > 0 && (
                                <button
                                  onClick={() => queueManager.reorderContextQueue(idx, idx - 1)}
                                  title="Move Up"
                                  className="p-1 text-zinc-500 hover:text-white transition-colors"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                onClick={() => queueManager.reorderContextQueue(idx, idx + 1)}
                                title="Move Down"
                                className="p-1 text-zinc-500 hover:text-white transition-colors"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              <button
                                onClick={() => queueManager.removeUpcomingContextTrack(idx)}
                                title="Remove"
                                className="p-1 text-zinc-500 hover:text-red-400 transition-colors"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 text-center flex flex-col items-center gap-1.5">
                <Music className="w-5 h-5 text-zinc-600" />
                <p className="text-xs text-zinc-400 font-medium">
                  {autoplay ? 'Generating smart continuation...' : 'End of queue'}
                </p>
                <p className="text-[11px] text-zinc-500">
                  {autoplay
                    ? 'Eligible tracks from the same artist will automatically start on completion.'
                    : 'Playback will stop naturally when this track ends.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
