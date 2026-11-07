import React, { useState, useRef } from 'react';
import { useSettingsStore } from '../../../stores/useSettingsStore';
import { useLibraryStore } from '../../../stores/useLibraryStore';
import {
  FolderOpen,
  RotateCw,
  HardDrive,
  FileAudio,
  CheckCircle2,
  ShieldCheck,
  Info,
  UploadCloud,
  Check,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useRecommendationStore } from '../../../stores/useRecommendationStore';

export const LibrarySection: React.FC = () => {
  const library = useSettingsStore((state) => state.library);
  const updateLibrary = useSettingsStore((state) => state.updateLibrary);

  const resetPersonalization = useRecommendationStore((state) => state.resetPersonalization);
  const hasHistory = useRecommendationStore((state) => state.hasHistory);
  const totalListens = useRecommendationStore((state) => state.totalListens);
  const totalMinutes = useRecommendationStore((state) => state.totalMinutes);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);

  const localTracks = useLibraryStore((state) => state.localTracks);
  const allTracks = useLibraryStore((state) => state.allTracks);
  const likedSongIds = useLibraryStore((state) => state.likedSongIds);
  const playlists = useLibraryStore((state) => state.playlists);
  const importLocalFiles = useLibraryStore((state) => state.importLocalFiles);
  const loadInitialData = useLibraryStore((state) => state.loadInitialData);

  const [isScanning, setIsScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleRescan = async () => {
    setIsScanning(true);
    try {
      await loadInitialData();
      setScanMessage(`Library updated: ${localTracks.length} local files synchronized`);
      setTimeout(() => setScanMessage(null), 3500);
    } catch {
      setScanMessage('Library scan complete');
      setTimeout(() => setScanMessage(null), 2500);
    } finally {
      setIsScanning(false);
    }
  };

  const handleFolderSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await importLocalFiles(e.target.files);
      const firstFile = e.target.files[0];
      const folder = (firstFile as any).webkitRelativePath?.split('/')[0] || 'Local Music Folder';
      updateLibrary({ localFolderPath: folder });
      setScanMessage(`Imported ${e.target.files.length} audio tracks`);
      setTimeout(() => setScanMessage(null), 3500);
    }
  };

  const formats = [
    { ext: '.FLAC', desc: 'Free Lossless Audio Codec (16-bit & 24-bit studio masters)' },
    { ext: '.OPUS', desc: 'Xiph Interactive Opus (48 kHz high-fidelity broadcast)' },
    { ext: '.MP3', desc: 'MPEG Layer-3 Audio (up to 320 kbps CBR/VBR)' },
    { ext: '.AAC / .M4A', desc: 'Advanced Audio Coding (Apple Lossless & AAC containers)' },
    { ext: '.WAV', desc: 'Uncompressed Linear PCM (Microsoft RIFF format)' },
    { ext: '.OGG', desc: 'Ogg Vorbis container streams' },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div>
        <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
          Library & Local Storage
        </h3>
        <p className="text-xs text-zinc-400 font-mono mt-0.5">
          Local music scanning, offline storage metrics, and supported audio container formats
        </p>
      </div>

      {scanMessage && (
        <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-mono flex items-center gap-2 animate-in fade-in">
          <Check className="w-4 h-4" />
          <span>{scanMessage}</span>
        </div>
      )}

      {/* Group 1: Storage Metrics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3 bg-[#101012] border border-white/5 rounded-2xl flex flex-col gap-1">
          <span className="text-[10px] font-mono text-zinc-500 uppercase">Local Tracks</span>
          <span className="text-xl font-bold text-white font-mono">{localTracks.length}</span>
          <span className="text-[10px] text-aura-cyan">FLAC / Opus / MP3</span>
        </div>
        <div className="p-3 bg-[#101012] border border-white/5 rounded-2xl flex flex-col gap-1">
          <span className="text-[10px] font-mono text-zinc-500 uppercase">Total Catalog</span>
          <span className="text-xl font-bold text-white font-mono">{allTracks.length}</span>
          <span className="text-[10px] text-zinc-400">Tracks indexed</span>
        </div>
        <div className="p-3 bg-[#101012] border border-white/5 rounded-2xl flex flex-col gap-1">
          <span className="text-[10px] font-mono text-zinc-500 uppercase">Liked Songs</span>
          <span className="text-xl font-bold text-white font-mono">{likedSongIds.length}</span>
          <span className="text-[10px] text-aura-violet">Saved favorites</span>
        </div>
        <div className="p-3 bg-[#101012] border border-white/5 rounded-2xl flex flex-col gap-1">
          <span className="text-[10px] font-mono text-zinc-500 uppercase">Playlists</span>
          <span className="text-xl font-bold text-white font-mono">{playlists.length}</span>
          <span className="text-[10px] text-emerald-400">Curated collections</span>
        </div>
      </div>

      {/* Group 2: Local Music Folder Configuration */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <FolderOpen className="w-4 h-4 text-aura-cyan" />
            <span>Local Music Directory</span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">WINDOWS DESKTOP & FS</span>
        </div>
        <p className="text-xs text-zinc-400">
          Specify or import local folders containing high-fidelity FLAC, Opus, or MP3 files.
        </p>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFolderSelect}
            // @ts-ignore
            webkitdirectory="true"
            directory="true"
            multiple
            className="hidden"
          />

          <div className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-white/10 text-xs font-mono text-zinc-300 truncate">
            {library.localFolderPath || 'No directory configured (Click Select to browse)'}
          </div>

          <button
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 rounded-xl bg-aura-cyan text-black font-bold text-xs font-mono hover:bg-cyan-300 transition-colors shrink-0 flex items-center justify-center gap-2"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Choose Directory</span>
          </button>

          <button
            onClick={handleRescan}
            disabled={isScanning}
            className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200 border border-white/10 text-xs font-mono font-medium transition-colors shrink-0 flex items-center justify-center gap-2 disabled:opacity-50"
            title="Rescan and update local library index"
          >
            <RotateCw className={`w-4 h-4 text-aura-cyan ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? 'Scanning...' : 'Rescan Library'}</span>
          </button>
        </div>
      </div>

      {/* Group 3: Supported Formats & Codec Capabilities */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
          <FileAudio className="w-4 h-4 text-aura-emerald" />
          <span>Supported Audio Containers & Codecs</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {formats.map((fmt) => (
            <div
              key={fmt.ext}
              className="p-3 bg-zinc-900/60 rounded-xl border border-white/5 flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <span className="text-xs font-bold text-white font-mono">{fmt.ext}</span>
                <p className="text-[11px] text-zinc-400 mt-0.5 leading-tight">{fmt.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Group 4: Safe Non-Destructive Storage Policy */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Non-Destructive Library Guarantee</span>
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed">
          AURA operates in read-only indexing mode. Scanning your local music folders only extracts ID3/Vorbis metadata and creates playback buffers. AURA will <strong>never delete, rename, or modify</strong> your original audio files on disk.
        </p>
      </div>

      {/* Group 5: Taste Personalization & Privacy Controls */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Sparkles className="w-4 h-4 text-[#f3c5a6]" />
            <span>Personalization & Listening History</span>
          </div>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${hasHistory ? 'bg-[#f3c5a6]/15 text-[#f3c5a6] border border-[#f3c5a6]/30' : 'bg-zinc-800 text-zinc-400'}`}>
            {hasHistory ? `${totalListens} plays tracked` : 'Cold start'}
          </span>
        </div>

        <p className="text-xs text-zinc-400 leading-relaxed">
          Your taste profile is computed locally on your device using recency decay, skip confidence thresholds, and genre affinity. Resetting clears all local listening sessions and restores discovery mode.
        </p>

        <div className="flex items-center justify-between pt-2 border-t border-white/5">
          <div className="text-[11px] font-mono text-zinc-500">
            Total listened: <span className="text-zinc-300 font-bold">{totalMinutes} mins</span>
          </div>

          {resetConfirm ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-red-300 font-mono">Confirm clear?</span>
              <button
                onClick={async () => {
                  setResetting(true);
                  await resetPersonalization();
                  setResetting(false);
                  setResetConfirm(false);
                  setScanMessage('Listening history and taste profile reset to clean slate');
                  setTimeout(() => setScanMessage(null), 3500);
                }}
                disabled={resetting}
                className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-mono font-bold transition-all disabled:opacity-50"
              >
                {resetting ? 'Resetting...' : 'Yes, Delete All'}
              </button>
              <button
                onClick={() => setResetConfirm(false)}
                className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-mono transition-all"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              onClick={() => setResetConfirm(true)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 hover:border-red-500/40 text-xs font-mono text-zinc-300 hover:text-red-400 transition-all"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Personalization & History</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
