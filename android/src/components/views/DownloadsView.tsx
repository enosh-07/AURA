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
  Database,
  ShieldCheck,
  Check,
  Wifi,
  X,
} from 'lucide-react';

export const DownloadsView: React.FC = () => {
  const {
    downloads,
    isLoading,
    isBatchDownloading,
    batchProgress,
    batchError,
    wifiOnlyDownloads,
    maxCacheMb,
    storageUsage,
    loadDownloads,
    cancelBatchDownload,
    setWifiOnlyDownloads,
    setMaxCacheMb,
    retryDownload,
    removeDownload,
    clearAllDownloads,
    openFolder,
  } = useDownloadStore();

  const playTrack = useAudioStore((state) => state.playTrack);
  const setActiveView = useUIStore((state) => state.setActiveView);

  const [activeTab, setActiveTab] = useState<'aura' | 'pc'>('aura');
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  useEffect(() => {
    loadDownloads();
  }, [loadDownloads]);

  const auraDownloads = downloads.filter((d) => d.destination === 'aura');
  const pcDownloads = downloads.filter((d) => d.destination === 'pc');

  const currentList = activeTab === 'aura' ? auraDownloads : pcDownloads;
  const completedAura = auraDownloads.filter((d) => d.status === 'complete');

  const handlePlayAllOffline = () => {
    if (completedAura.length === 0) return;
    const tracksToPlay: Track[] = completedAura.map((record) => {
      if (record.track) return record.track;
      return {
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
    });
    playTrack(tracksToPlay[0], tracksToPlay);
  };

  const handleClearAll = async () => {
    setIsClearing(true);
    await clearAllDownloads(activeTab);
    setIsClearing(false);
    setShowClearConfirm(false);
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
    <div className="w-full max-w-full min-w-0 flex flex-col gap-6 pb-32 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-white tracking-tight flex items-center gap-3">
            <Download className="w-7 h-7 text-[#f3c5a6]" />
            Offline Storage & Vault
          </h1>
          <p className="text-xs text-[#8f867e] mt-1">
            Zero-latency, 100% offline master audio files cached locally on this device.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {completedAura.length > 0 && activeTab === 'aura' && (
            <button
              onClick={handlePlayAllOffline}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-aura-cyan to-aura-violet text-aura-void text-xs font-bold transition-all shadow-md hover:scale-105 active:scale-95"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Play All Offline</span>
            </button>
          )}

          <button
            onClick={openFolder}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#251e1a] hover:bg-[#322822] text-[#f3c5a6] border border-[#f3c5a6]/30 text-xs font-bold transition-all shadow-md hover:scale-105"
            title="Open downloads directory in system file explorer"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Filesystem</span>
          </button>
        </div>
      </div>

      {/* Live Batch Downloading Banner */}
      {isBatchDownloading && batchProgress && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-aura-violet/20 via-aura-cyan/20 to-aura-violet/20 border border-aura-cyan/40 flex flex-col gap-2.5 animate-in fade-in">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 text-aura-cyan animate-spin" />
              <span className="text-xs font-bold text-white">Batch Downloading Collection</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-aura-cyan">
                {batchProgress.completed} / {batchProgress.total} ({batchProgress.percent}%)
              </span>
              <button
                type="button"
                onClick={() => cancelBatchDownload()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/40 text-rose-300 text-[11px] font-bold transition-all active:scale-95"
              >
                <X className="w-3 h-3" />
                <span>Cancel</span>
              </button>
            </div>
          </div>
          <div className="w-full bg-white/10 rounded-full h-2 overflow-hidden">
            <div
              className="bg-gradient-to-r from-aura-cyan to-aura-violet h-full transition-all duration-300"
              style={{ width: `${batchProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {batchError && (
        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2 text-xs text-amber-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{batchError}</span>
        </div>
      )}

      {/* Offline Policy Controls: Wi-Fi Only & Cache Storage Cap */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/[0.025] border border-white/[0.07]">
        <button
          type="button"
          onClick={() => setWifiOnlyDownloads(!wifiOnlyDownloads)}
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all active:scale-95 ${
            wifiOnlyDownloads
              ? 'bg-aura-cyan/15 border-aura-cyan/40 text-aura-cyan'
              : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white'
          }`}
        >
          <Wifi className="w-3.5 h-3.5" />
          <span>Wi-Fi Only Offline Sync: {wifiOnlyDownloads ? 'ON' : 'OFF'}</span>
        </button>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-mono text-slate-400 mr-1">Storage Cap:</span>
          {[
            { label: 'Unlimited', value: 0 },
            { label: '500 MB', value: 500 },
            { label: '1 GB', value: 1024 },
            { label: '2 GB', value: 2048 },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setMaxCacheMb(opt.value)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border transition-all active:scale-95 ${
                maxCacheMb === opt.value
                  ? 'bg-[#f3c5a6]/20 border-[#f3c5a6]/45 text-[#f3c5a6]'
                  : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Storage Telemetry Dashboard Card */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-3xl bg-gradient-to-br from-white/[0.04] to-white/[0.01] border border-white/10 shadow-xl">
        {/* Footprint Metric */}
        <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-white/[0.02] border border-white/5">
          <div className="w-10 h-10 rounded-xl bg-[#f3c5a6]/15 border border-[#f3c5a6]/30 flex items-center justify-center text-[#f3c5a6] shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-mono text-[#8f867e] uppercase">Device Footprint</p>
            <p className="text-lg font-mono font-bold text-white">{storageUsage.formattedSize}</p>
          </div>
        </div>

        {/* Offline Tracks Metric */}
        <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-white/[0.02] border border-white/5">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-mono text-[#8f867e] uppercase">Offline Available</p>
            <p className="text-lg font-mono font-bold text-white">{storageUsage.trackCount} Tracks</p>
          </div>
        </div>

        {/* Storage Maintenance & Cache Clear */}
        <div className="flex items-center justify-between sm:justify-end gap-2 p-3 rounded-2xl bg-white/[0.02] border border-white/5">
          {showClearConfirm ? (
            <div className="flex items-center gap-2 w-full justify-between sm:justify-end">
              <span className="text-[11px] text-rose-300">Delete all offline files?</span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={handleClearAll}
                  disabled={isClearing}
                  className="px-3 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold transition-colors"
                >
                  {isClearing ? 'Deleting...' : 'Yes, Delete'}
                </button>
                <button
                  onClick={() => setShowClearConfirm(false)}
                  className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setShowClearConfirm(true)}
              disabled={downloads.length === 0}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-300 text-xs font-semibold transition-all disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Cache & Offline Storage</span>
            </button>
          )}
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
          Exported Files ({pcDownloads.length})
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
                        className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white"
                        title="Play offline track"
                      >
                        <Play className="w-5 h-5 fill-current" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col min-w-0">
                    <span className="text-sm font-bold text-white truncate">{record.trackTitle}</span>
                    <span className="text-xs text-[#8f867e] truncate">{record.trackArtist}</span>
                    <div className="flex items-center gap-2 mt-0.5">
                      {record.codec && (
                        <span className="px-1.5 py-0.2 rounded bg-white/5 text-[9px] font-mono text-aura-cyan">
                          {record.codec}
                        </span>
                      )}
                      {record.fileSizeBytes > 0 && (
                        <span className="text-[10px] text-[#6e665f] font-mono">
                          {(record.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: Status & Actions */}
                <div className="flex items-center gap-3">
                  {isDownloading && (
                    <div className="flex items-center gap-2 text-xs text-aura-cyan">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span className="font-mono">{Math.round((record.progress || 0) * 100)}%</span>
                    </div>
                  )}

                  {isComplete && (
                    <span className="flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span className="hidden sm:inline">Offline Ready</span>
                    </span>
                  )}

                  {isFailed && (
                    <button
                      onClick={() => retryDownload(record.trackId, record.destination)}
                      className="flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Retry</span>
                    </button>
                  )}

                  <button
                    onClick={() => removeDownload(record.trackId, record.destination)}
                    className="p-2 rounded-xl text-aura-muted hover:text-rose-400 hover:bg-white/5 transition-colors"
                    title="Remove offline copy"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Empty State */
        <div className="flex flex-col items-center justify-center p-16 text-center text-[#8f867e] gap-3 bg-white/[0.01] rounded-3xl border border-white/[0.04]">
          <div className="w-16 h-16 rounded-full bg-[#f3c5a6]/10 border border-[#f3c5a6]/20 flex items-center justify-center text-[#f3c5a6] mb-2">
            <WifiOff className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-white">No offline songs saved yet</h3>
          <p className="text-xs text-[#8f867e] max-w-md leading-relaxed">
            Download individual tracks or tap "Download All" on any album or playlist to enjoy instant zero-data playback anywhere.
          </p>
          <button
            onClick={() => setActiveView('search')}
            className="mt-3 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-aura-cyan to-aura-violet text-aura-void text-xs font-bold hover:scale-105 transition-transform shadow-md"
          >
            Find Music to Download
          </button>
        </div>
      )}
    </div>
  );
};
