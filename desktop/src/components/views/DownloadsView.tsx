import React, { useState, useEffect } from 'react';
import { useDownloadStore } from '../../stores/useDownloadStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useUIStore } from '../../stores/useUIStore';
import { DownloadRecord } from '../../platform/downloads';
import { revealInFinder, checkFileExists } from '../../platform/filesystem';
import { Track } from '../../types/audio';
import {
  Download,
  WifiOff,
  HardDrive,
  FolderOpen,
  Play,
  RotateCw,
  Trash2,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Music,
  Sparkles,
  Scissors,
} from 'lucide-react';

export const DownloadsView: React.FC = () => {
  const {
    downloads,
    isLoading,
    loadDownloads,
    retryDownload,
    removeDownload,
    openFolder,
  } = useDownloadStore();

  const playTrack = useAudioStore((state) => state.playTrack);
  const setActiveView = useUIStore((state) => state.setActiveView);

  const [activeTab, setActiveTab] = useState<'aura' | 'pc'>('aura');

  useEffect(() => {
    loadDownloads();
  }, [loadDownloads]);

  const auraDownloads = downloads.filter((d) => d.destination === 'aura');
  const pcDownloads = downloads.filter((d) => d.destination === 'pc');

  const currentList = activeTab === 'aura' ? auraDownloads : pcDownloads;

  // Compute total disk usage
  const totalSizeBytes = downloads
    .filter((d) => d.status === 'complete')
    .reduce((acc, d) => acc + (d.fileSizeBytes || 0), 0);

  const formatSize = (bytes: number) => {
    if (!bytes || bytes === 0) return '0 MB';
    if (bytes >= 1024 * 1024 * 1024) {
      return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const formatDate = (timestampMs: number) => {
    if (!timestampMs) return '';
    const date = new Date(timestampMs);
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const handlePlayRecord = async (record: DownloadRecord) => {
    if (record.localPath) {
      const exists = await checkFileExists(record.localPath);
      if (!exists) {
        alert(`Downloaded file missing or deleted at: ${record.localPath}`);
        loadDownloads();
        return;
      }
    }

    if (record.track) {
      playTrack(record.track);
      return;
    }
    // Reconstruct canonical Track from record metadata
    const reconstructedTrack: Track = {
      id: record.trackId,
      title: record.trackTitle,
      artist: record.trackArtist,
      album: record.album || 'Single',
      duration: record.duration || 180,
      artwork: record.artwork,
      artworkUrl: record.artwork,
      audioUrl: record.localPath || '',
      codec: record.codec,
      isLossless: record.qualityTier === 'HI_RES_LOSSLESS',
      genre: 'Music',
      isOnline: false,
    };
    playTrack(reconstructedTrack);
  };

  return (
    <div className="flex flex-col gap-6 pb-32 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-white tracking-tight flex items-center gap-3">
            <Download className="w-7 h-7 text-[#f3c5a6]" />
            Downloads & Offline
          </h1>
          <p className="text-xs text-[#8f867e] mt-1">
            Manage files stored inside AURA for zero-data listening and exports on your PC.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white/[0.03] border border-white/[0.06] text-xs">
            <span className="text-[#8f867e]">Footprint:</span>
            <span className="font-mono font-bold text-[#f3c5a6]">{formatSize(totalSizeBytes)}</span>
          </div>

          <button
            onClick={openFolder}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#251e1a] hover:bg-[#322822] text-[#f3c5a6] border border-[#f3c5a6]/30 text-xs font-bold transition-all shadow-md hover:scale-105"
            title="Open downloads directory in system file explorer"
          >
            <FolderOpen className="w-4 h-4" />
            Open Folder
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-white/[0.06] pb-3">
        <button
          onClick={() => setActiveTab('aura')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition-all ${
            activeTab === 'aura'
              ? 'bg-[#251e1a] text-[#f3c5a6] shadow-inner border border-[#f3c5a6]/30'
              : 'text-[#8f867e] hover:text-[#fbf6f1] hover:bg-white/[0.04]'
          }`}
        >
          <WifiOff className="w-3.5 h-3.5" />
          Available Offline ({auraDownloads.length})
        </button>

        <button
          onClick={() => setActiveTab('pc')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition-all ${
            activeTab === 'pc'
              ? 'bg-cyan-950/50 text-cyan-300 shadow-inner border border-cyan-500/30'
              : 'text-[#8f867e] hover:text-[#fbf6f1] hover:bg-white/[0.04]'
          }`}
        >
          <HardDrive className="w-3.5 h-3.5" />
          Downloaded to PC ({pcDownloads.length})
        </button>
      </div>

      {/* Track List or Empty State */}
      {currentList.length > 0 ? (
        <div className="flex flex-col gap-2">
          {currentList.map((record, index) => {
            const isComplete = record.status === 'complete';
            const isDownloading = record.status === 'downloading';
            const isFailed = record.status === 'failed';

            return (
              <div
                key={record.id}
                className="group flex items-center justify-between p-3 rounded-2xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.04] hover:border-white/[0.08] transition-all"
              >
                {/* Left: Index & Artwork & Details */}
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <span className="text-xs font-mono text-[#6e665f] w-5 text-center">
                    {index + 1}
                  </span>

                  <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-black/40 flex-shrink-0 border border-white/10 group">
                    <img
                      src={record.artwork || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200'}
                      alt={record.trackTitle}
                      className="w-full h-full object-cover"
                    />
                    {isComplete && (
                      <button
                        onClick={() => handlePlayRecord(record)}
                        className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white"
                      >
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </button>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3
                        onClick={() => isComplete && handlePlayRecord(record)}
                        className={`text-sm font-bold truncate ${
                          isComplete ? 'text-white hover:text-[#f3c5a6] cursor-pointer' : 'text-[#c4b9af]'
                        }`}
                      >
                        {record.trackTitle}
                      </h3>
                      {record.qualityTier === 'HI_RES_LOSSLESS' && (
                        <span className="text-[10px] font-bold text-amber-300 px-1.5 py-0.2 rounded bg-amber-500/10 border border-amber-500/20">
                          Lossless
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#8f867e] truncate mt-0.5">
                      {record.trackArtist} {record.album ? `• ${record.album}` : ''}
                    </p>
                  </div>
                </div>

                {/* Center / Right: Status & Meta */}
                <div className="flex items-center gap-4 flex-shrink-0">
                  {/* Status Indicator */}
                  {isDownloading ? (
                    <div className="flex flex-col items-end gap-1 w-32">
                      <div className="flex items-center gap-2 w-full">
                        <div className="flex-1 bg-white/10 rounded-full h-1.5 overflow-hidden">
                          <div
                            className="bg-[#f3c5a6] h-full transition-all duration-200"
                            style={{ width: `${Math.round(record.progress * 100)}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-mono text-[#f3c5a6]">
                          {Math.round(record.progress * 100)}%
                        </span>
                      </div>
                      {record.downloadSpeedBps ? (
                        <span className="text-[10px] font-mono text-[#8f867e]">
                          {(record.downloadSpeedBps / 1024).toFixed(0)} KB/s
                        </span>
                      ) : null}
                    </div>
                  ) : isComplete ? (
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Saved</span>
                    </div>
                  ) : isFailed ? (
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-400 bg-red-500/10 px-2.5 py-1 rounded-full border border-red-500/20">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>{record.error || 'Failed'}</span>
                    </div>
                  ) : null}

                  {/* Size & Format */}
                  <div className="hidden md:flex flex-col items-end text-right w-24">
                    <span className="text-xs font-mono text-white">
                      {formatSize(record.fileSizeBytes)}
                    </span>
                    <span className="text-[10px] text-[#6e665f] uppercase tracking-wider">
                      {record.codec || 'Audio'}
                    </span>
                  </div>

                  {/* Date */}
                  <span className="hidden lg:block text-xs text-[#6e665f] font-mono w-24 text-right">
                    {formatDate(record.downloadedAt)}
                  </span>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-1">
                    {isFailed && (
                      <button
                        onClick={() => retryDownload(record.trackId, record.destination)}
                        className="p-2 rounded-xl text-[#8f867e] hover:text-[#f3c5a6] hover:bg-white/5 transition-colors"
                        title="Retry download"
                      >
                        <RotateCw className="w-4 h-4" />
                      </button>
                    )}

                    {isComplete && (
                      <button
                        onClick={() => setActiveView('cutter')}
                        className="p-2 rounded-xl text-[#8f867e] hover:text-[#f3c5a6] hover:bg-white/5 transition-colors"
                        title="Open in MP3 Cutter"
                      >
                        <Scissors className="w-4 h-4" />
                      </button>
                    )}

                    {isComplete && record.localPath && (
                      <button
                        onClick={() => revealInFinder(record.localPath!)}
                        className="p-2 rounded-xl text-[#8f867e] hover:text-white hover:bg-white/5 transition-colors"
                        title="Reveal in file manager"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      onClick={() => removeDownload(record.trackId, record.destination)}
                      className="p-2 rounded-xl text-[#8f867e] hover:text-red-400 hover:bg-red-500/10 transition-colors"
                      title="Remove from downloads"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Empty State */
        <div className="flex flex-col items-center justify-center p-16 text-center text-[#8f867e] gap-3 bg-white/[0.01] rounded-3xl border border-white/[0.04]">
          {activeTab === 'aura' ? (
            <>
              <div className="w-16 h-16 rounded-full bg-[#f3c5a6]/10 border border-[#f3c5a6]/20 flex items-center justify-center text-[#f3c5a6] mb-2">
                <WifiOff className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-white">No offline songs saved yet</h3>
              <p className="text-xs text-[#8f867e] max-w-md leading-relaxed">
                Save songs with "Available Offline" from any track menu to play anytime without using internet bandwidth.
              </p>
              <button
                onClick={() => setActiveView('search')}
                className="mt-3 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-aura-cyan to-aura-violet text-aura-void text-xs font-bold hover:scale-105 transition-transform shadow-md"
              >
                Find Music to Download
              </button>
            </>
          ) : (
            <>
              <div className="w-16 h-16 rounded-full bg-cyan-950/40 border border-cyan-500/20 flex items-center justify-center text-cyan-400 mb-2">
                <HardDrive className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-white">No files downloaded to PC yet</h3>
              <p className="text-xs text-[#8f867e] max-w-md leading-relaxed">
                Use "Download to PC" on any track to export high-quality audio files directly into your personal music folders.
              </p>
              <button
                onClick={() => setActiveView('search')}
                className="mt-3 px-5 py-2.5 rounded-2xl bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-xs font-bold hover:bg-cyan-500/30 transition-all shadow-md"
              >
                Explore Songs
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
