import React, { useState } from 'react';
import {
  playlistImportService,
  SupportedPlatform,
  ParsedExternalPlaylist,
  MatchResultItem,
  MatchProgress,
} from '../../services/playlistImport.service';
import { useUIStore } from '../../stores/useUIStore';
import {
  X,
  ArrowDownToLine,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Music,
  Sparkles,
  ListMusic,
  ExternalLink,
  FileText,
  RotateCcw,
} from 'lucide-react';

interface PlaylistImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess?: (playlistId: string) => void;
}

export const PlaylistImportModal: React.FC<PlaylistImportModalProps> = ({
  isOpen,
  onClose,
  onImportSuccess,
}) => {
  const setActiveView = useUIStore((state) => state.setActiveView);

  const [platform, setPlatform] = useState<SupportedPlatform>('spotify');
  const [inputUrl, setInputUrl] = useState('');
  const [isInspecting, setIsInspecting] = useState(false);
  const [isMatching, setIsMatching] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const [inspectedPlaylist, setInspectedPlaylist] = useState<ParsedExternalPlaylist | null>(null);
  const [matchProgress, setMatchProgress] = useState<MatchProgress | null>(null);
  const [matchedResults, setMatchedResults] = useState<MatchResultItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  if (!isOpen) return null;

  const handleInputChange = (val: string) => {
    let clean = val;
    const detectedFromRaw = playlistImportService.detectPlatform(val);
    // Extract URL even from multi-line mobile share sheets (unless user pasted plain song lines)
    if (val.includes('http') && detectedFromRaw !== 'text') {
      const match = val.match(/https?:\/\/[^\s"'<>]+/);
      if (match) {
        clean = match[0].replace(/[,.;!?\)\]]+$/, '');
      }
    } else if (val.includes('http') && !val.includes('\n')) {
      const match = val.match(/https?:\/\/[^\s"'<>]+/);
      if (match) {
        clean = match[0].replace(/[,.;!?\)\]]+$/, '');
      }
    }
    setInputUrl(clean);
    setInspectError(null);
    const detected = playlistImportService.detectPlatform(clean);
    if (detected !== 'text' || clean.trim().startsWith('http') || clean.trim().startsWith('spotify:')) {
      setPlatform(detected);
    }
  };

  const handleInspect = async () => {
    if (!inputUrl.trim()) {
      setInspectError('Please enter a valid playlist URL or list of songs.');
      return;
    }

    setIsInspecting(true);
    setInspectError(null);
    setInspectedPlaylist(null);
    setMatchedResults([]);
    setMatchProgress(null);

    try {
      const res = await playlistImportService.inspectExternalPlaylist(inputUrl, platform);
      if (!res.tracks || res.tracks.length === 0) {
        setInspectError(
          res.errorMessage ||
          'Could not find any songs in this playlist. Please ensure the playlist is public or paste the song titles directly.'
        );
      } else {
        setInspectedPlaylist(res);
      }
    } catch (err: any) {
      setInspectError(err?.message || 'Failed to inspect playlist. Please verify the URL.');
    } finally {
      setIsInspecting(false);
    }
  };

  const handleStartMatching = async () => {
    if (!inspectedPlaylist || inspectedPlaylist.tracks.length === 0) return;

    setIsMatching(true);
    setMatchProgress({
      current: 0,
      total: inspectedPlaylist.tracks.length,
      percentage: 0,
      matchedCount: 0,
      currentSong: inspectedPlaylist.tracks[0].title,
    });

    try {
      const results = await playlistImportService.matchPlaylistTracks(
        inspectedPlaylist.tracks,
        (progress) => {
          setMatchProgress(progress);
        }
      );
      setMatchedResults(results);
    } catch (err) {
      console.warn('Error during track matching:', err);
    } finally {
      setIsMatching(false);
    }
  };

  const handleSavePlaylist = async () => {
    if (!inspectedPlaylist || inspectedPlaylist.tracks.length === 0) return;

    setIsSaving(true);
    setInspectError(null);
    try {
      const newPl = await playlistImportService.importAndSaveAll(
        inspectedPlaylist,
        matchedResults
      );

      onClose();
      if (onImportSuccess) {
        onImportSuccess(newPl.id);
      } else {
        setActiveView('playlist', newPl.id);
      }
    } catch (err: any) {
      setInspectError(err?.message || 'Failed to save playlist.');
    } finally {
      setIsSaving(false);
    }
  };


  const hasInput = inputUrl.trim().length > 0;
  const platformTheme = {
    spotify: {
      halo: hasInput ? 'bg-emerald-500/25' : 'bg-teal-500/15',
      inputBorder: hasInput ? 'border-emerald-400/60 shadow-[0_0_24px_rgba(16,185,129,0.16)]' : 'border-white/[0.1]',
      chip: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
      label: 'Spotify',
    },
    jiosaavn: {
      halo: hasInput ? 'bg-teal-500/25' : 'bg-teal-500/15',
      inputBorder: hasInput ? 'border-teal-400/60 shadow-[0_0_24px_rgba(20,184,166,0.16)]' : 'border-white/[0.1]',
      chip: 'bg-teal-500/15 text-teal-300 border-teal-400/35',
      label: 'JioSaavn',
    },
    youtube: {
      halo: hasInput ? 'bg-rose-500/25' : 'bg-teal-500/15',
      inputBorder: hasInput ? 'border-rose-400/60 shadow-[0_0_24px_rgba(244,63,94,0.16)]' : 'border-white/[0.1]',
      chip: 'bg-rose-500/15 text-rose-300 border-rose-400/35',
      label: 'YouTube',
    },
    apple: {
      halo: hasInput ? 'bg-pink-500/25' : 'bg-teal-500/15',
      inputBorder: hasInput ? 'border-pink-400/60 shadow-[0_0_24px_rgba(236,72,153,0.16)]' : 'border-white/[0.1]',
      chip: 'bg-pink-500/15 text-pink-300 border-pink-400/35',
      label: 'Apple Music',
    },
    text: {
      halo: hasInput ? 'bg-cyan-500/20' : 'bg-teal-500/15',
      inputBorder: hasInput ? 'border-cyan-400/50 shadow-[0_0_20px_rgba(6,182,212,0.14)]' : 'border-white/[0.1]',
      chip: 'bg-white/10 text-slate-200 border-white/20',
      label: 'Song List',
    },
  }[platform];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-6 bg-black/85 backdrop-blur-xl animate-fade-in"
    >
      <div
        className="relative w-full max-w-xl max-h-[90vh] sm:max-h-[88vh] flex flex-col bg-[#0c0e15] border-t sm:border border-white/[0.12] rounded-t-3xl sm:rounded-3xl shadow-[0_-12px_60px_rgba(0,0,0,0.85)] sm:shadow-[0_28px_80px_rgba(0,0,0,0.85)] overflow-hidden pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Bottom-Sheet Drag Handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <span className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Dynamic Platform-Colored Ambient Header Glow */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-80 h-40 rounded-full blur-3xl transition-colors duration-500 ${platformTheme.halo}`}
        />

        {/* Header */}
        <div className="relative flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-white/[0.08] bg-white/[0.02]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-teal-400/25 to-emerald-500/10 border border-teal-400/35 flex items-center justify-center text-teal-300 shadow-inner shrink-0">
              <ArrowDownToLine size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white tracking-tight">Import Playlist</h2>
                <span className="px-1.5 py-0.5 rounded-full bg-teal-500/15 border border-teal-400/25 text-[9px] font-mono font-bold text-teal-300 uppercase">
                  320k
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">Transfer playlists seamlessly into AURA</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.06] transition-colors shrink-0 active:scale-95"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content Body */}
        <div className="relative flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {/* Platform Pills */}
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-2.5">
              Source Platform
            </label>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'spotify', label: 'Spotify', dot: 'bg-emerald-400', active: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/50 shadow-sm shadow-emerald-500/20' },
                  { id: 'jiosaavn', label: 'JioSaavn', dot: 'bg-teal-400', active: 'bg-teal-500/15 text-teal-300 border-teal-400/50 shadow-sm shadow-teal-500/20' },
                  { id: 'youtube', label: 'YouTube', dot: 'bg-rose-400', active: 'bg-rose-500/15 text-rose-300 border-rose-400/50 shadow-sm shadow-rose-500/20' },
                  { id: 'apple', label: 'Apple Music', dot: 'bg-pink-400', active: 'bg-pink-500/15 text-pink-300 border-pink-400/50 shadow-sm shadow-pink-500/20' },
                  { id: 'text', label: 'Text / List', dot: 'bg-slate-400', active: 'bg-white/15 text-white border-white/30 shadow-sm' },
                ] as const
              ).map((p) => {
                const isActive = platform === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setPlatform(p.id);
                      setInspectError(null);
                    }}
                    className={`inline-flex items-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold border transition-all active:scale-95 ${
                      isActive
                        ? p.active
                        : 'bg-white/[0.04] text-slate-400 border-white/[0.07] hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${isActive ? p.dot : 'bg-white/25'}`} />
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* URL / Text Input */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label className="text-xs font-medium text-slate-300 truncate">
                {platform === 'text' ? 'Song List (Artist - Title)' : `${platform.toUpperCase()} Playlist or Video URL`}
              </label>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const text = await navigator.clipboard.readText();
                    if (text && text.trim()) {
                      handleInputChange(text);
                    } else {
                      setInspectError('Clipboard is empty. Copy a playlist link first and tap Paste.');
                    }
                  } catch (e) {
                    console.warn('Clipboard read failed:', e);
                    setInspectError('Could not read clipboard automatically. Long-press the box above and tap Paste.');
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-teal-500/10 hover:bg-teal-500/20 border border-teal-400/25 text-[11px] text-teal-300 font-semibold shrink-0 flex items-center gap-1 active:scale-95 transition-all"
              >
                <span>Paste from Clipboard</span>
              </button>
            </div>
            {platform === 'text' ? (
              <textarea
                value={inputUrl}
                onChange={(e) => handleInputChange(e.target.value)}
                rows={4}
                placeholder={`Arijit Singh - Kesariya\nThe Weeknd - Blinding Lights\nS. S. Thaman - The Rise of Ojas Gambheera`}
                className="w-full px-3.5 py-3 bg-black/50 border border-white/10 rounded-2xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-teal-400/60 transition-colors resize-none font-mono"
              />
            ) : (
              <div className="relative flex items-center">
                <input
                  type="text"
                  value={inputUrl}
                  onChange={(e) => handleInputChange(e.target.value)}
                  placeholder={
                    platform === 'spotify'
                      ? 'https://open.spotify.com/playlist/...'
                      : platform === 'jiosaavn'
                      ? 'https://www.jiosaavn.com/featured/... or /playlist/...'
                      : platform === 'youtube'
                      ? 'https://music.youtube.com/playlist?list=...'
                      : 'https://music.apple.com/.../playlist/...'
                  }
                  className={`w-full pl-3.5 pr-28 py-3 bg-black/50 border rounded-2xl text-xs text-white placeholder-slate-500 focus:outline-none transition-all duration-300 ${platformTheme.inputBorder}`}
                />
                <button
                  type="button"
                  onClick={handleInspect}
                  disabled={isInspecting || !inputUrl.trim()}
                  className="absolute right-1.5 top-1.5 bottom-1.5 px-3.5 bg-gradient-to-r from-teal-400 to-emerald-400 hover:brightness-110 disabled:opacity-40 text-black text-xs font-extrabold rounded-xl shadow-md shadow-teal-500/20 transition-all flex items-center gap-1.5 active:scale-95"
                >
                  {isInspecting ? (
                    <>
                      <Loader2 size={12} className="animate-spin" />
                      <span>Checking...</span>
                    </>
                  ) : (
                    <span>Inspect</span>
                  )}
                </button>
              </div>
            )}
          </div>

          {platform === 'text' && (
            <button
              type="button"
              onClick={handleInspect}
              disabled={isInspecting || !inputUrl.trim()}
              className="w-full py-3 bg-gradient-to-r from-teal-400 to-emerald-400 hover:brightness-110 disabled:opacity-40 text-black text-xs font-extrabold rounded-2xl shadow-lg shadow-teal-500/20 transition-all flex items-center justify-center gap-1.5 active:scale-[0.99]"
            >
              {isInspecting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              <span>Inspect Songs List</span>
            </button>
          )}

          {/* Error Message */}
          {inspectError && (
            <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-2xl space-y-2.5 text-rose-200 text-xs">
              <div className="flex items-start gap-2.5">
                <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-400" />
                <span className="flex-1 leading-relaxed">{inspectError}</span>
              </div>
              {platform !== 'text' && (
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setPlatform('text');
                      setInputUrl('');
                      setInspectError(null);
                    }}
                    className="px-3 py-1.5 bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-teal-300 text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5"
                  >
                    <FileText size={14} />
                    <span>Paste Songs in Text / List Tab Instead</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Inspected Preview Card & 1-Click Import */}
          {inspectedPlaylist && (
            <div className="space-y-4 animate-fade-in">
              <div className="p-4 bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-teal-400/30 rounded-2xl space-y-3.5 shadow-lg">
                {/* Source -> AURA Visual Bridge */}
                <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-black/40 border border-white/[0.07]">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase border ${platformTheme.chip}`}>
                    {inspectedPlaylist.platform}
                  </span>
                  <div className="flex items-center gap-1.5 flex-1 mx-2.5">
                    <span className="h-[1px] flex-1 bg-gradient-to-r from-white/15 via-teal-400/60 to-emerald-400/80" />
                    <Sparkles size={11} className="text-teal-300 shrink-0 animate-pulse" />
                    <span className="h-[1px] flex-1 bg-gradient-to-r from-emerald-400/80 to-white/15" />
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-teal-500/15 border border-teal-400/30 text-teal-300 text-[10px] font-mono font-bold uppercase">
                    AURA 320k
                  </span>
                </div>

                <div className="flex items-center gap-3.5">
                  {inspectedPlaylist.coverUrl ? (
                    <img
                      src={inspectedPlaylist.coverUrl}
                      alt={inspectedPlaylist.title}
                      className="w-16 h-16 rounded-2xl object-cover shadow-lg shrink-0 border border-white/15"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-2xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-300 shrink-0">
                      <ListMusic size={24} />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <span className="inline-flex px-2 py-0.5 bg-teal-500/20 border border-teal-400/25 text-teal-300 text-[10px] font-mono font-bold rounded-full uppercase tracking-wider">
                      {inspectedPlaylist.platform}
                    </span>
                    <h3 className="text-sm font-bold text-white truncate mt-1">
                      {inspectedPlaylist.title}
                    </h3>
                    <p className="text-xs text-teal-300 font-medium mt-0.5">
                      {inspectedPlaylist.totalTracks} tracks ready to import
                    </p>
                  </div>
                </div>

                {/* Track List Preview */}
                <div className="max-h-52 overflow-y-auto space-y-1 pr-1 divide-y divide-white/[0.05] border border-white/[0.08] rounded-2xl p-2 bg-black/40">
                  {inspectedPlaylist.tracks.map((item, idx) => {
                    const matchedItem = matchedResults[idx];
                    const isMatched = matchedItem?.status === 'matched';
                    return (
                      <div
                        key={idx}
                        className="flex items-center justify-between py-2 px-2 text-xs rounded-xl hover:bg-white/[0.03]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="text-[10px] text-slate-500 font-mono w-5 text-right shrink-0">
                            {idx + 1}
                          </span>
                          <div className="truncate min-w-0">
                            <p className="text-white font-semibold truncate">
                              {matchedItem?.matchedTrack?.title || item.title}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {matchedItem?.matchedTrack?.artist || item.artist}
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0 ml-2">
                          <span className={`px-2 py-0.5 text-[9px] rounded-full font-mono font-bold ${
                            isMatched
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : 'bg-teal-500/15 text-teal-300 border border-teal-400/25'
                          }`}>
                            {isMatched ? '320k MASTER' : '320k READY'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Primary Action Buttons */}
                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedPlaylist(null);
                      setMatchedResults([]);
                      setMatchProgress(null);
                      setInputUrl('');
                    }}
                    className="px-3.5 py-3 bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 text-xs font-semibold rounded-2xl border border-white/10 transition-colors flex items-center gap-1.5 shrink-0 active:scale-95"
                  >
                    <RotateCcw size={14} />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePlaylist}
                    disabled={isSaving}
                    className="flex-1 py-3 px-4 bg-gradient-to-r from-teal-400 to-emerald-400 hover:brightness-110 disabled:opacity-40 text-black text-xs font-extrabold rounded-2xl shadow-lg shadow-teal-500/25 transition-all flex items-center justify-center gap-2 active:scale-[0.99]"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 size={16} className="animate-spin shrink-0" />
                        <span className="truncate">Importing {inspectedPlaylist.totalTracks} Songs...</span>
                      </>
                    ) : (
                      <>
                        <ArrowDownToLine size={16} className="shrink-0" />
                        <span className="truncate">Import All {inspectedPlaylist.totalTracks} Songs to AURA</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 text-center">
                  All {inspectedPlaylist.totalTracks} songs will be permanently added to your library in 320 kbps audio.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
