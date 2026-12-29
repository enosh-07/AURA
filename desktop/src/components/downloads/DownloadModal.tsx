import React, { useState } from 'react';
import { useDownloadStore } from '../../stores/useDownloadStore';
import {
  Download,
  HardDrive,
  WifiOff,
  CheckCircle2,
  AlertCircle,
  X,
  Loader2,
  Sparkles,
  StopCircle,
} from 'lucide-react';
import { checkDownloadAuthorization } from '../../platform/downloads';

export const DownloadModal: React.FC = () => {
  const {
    selectedTrackForDownload,
    isDownloadModalOpen,
    closeDownloadModal,
    downloadToPC,
    downloadToAura,
    cancelDownload,
    downloads,
  } = useDownloadStore();

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isDownloadModalOpen || !selectedTrackForDownload) return null;

  const track = selectedTrackForDownload;
  const auraRecord = downloads.find((d) => d.trackId === track.id && d.destination === 'aura');
  const pcRecord = downloads.find((d) => d.trackId === track.id && d.destination === 'pc');

  const isAuraComplete = auraRecord?.status === 'complete';
  const isAuraDownloading = auraRecord?.status === 'downloading';
  const isPcDownloading = pcRecord?.status === 'downloading';

  const authStatus = checkDownloadAuthorization(track);

  const formatBytes = (bytes?: number) => {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.round(bytes / 1024)} KB`;
  };

  const formatSpeed = (speedBps?: number) => {
    if (!speedBps || speedBps <= 0) return '';
    if (speedBps >= 1024 * 1024) return `${(speedBps / (1024 * 1024)).toFixed(1)} MB/s`;
    return `${Math.round(speedBps / 1024)} KB/s`;
  };

  const handleDownloadPC = async () => {
    setErrorMessage(null);
    if (!authStatus.authorized) {
      setErrorMessage(authStatus.reason || 'This track is not authorized for download.');
      return;
    }
    try {
      await downloadToPC(track);
    } catch (err: any) {
      if (err?.message !== 'Download cancelled by user' && err?.name !== 'AbortError') {
        setErrorMessage(err?.message || 'Download to PC failed');
      }
    }
  };

  const handleDownloadAura = async () => {
    setErrorMessage(null);
    if (!authStatus.authorized) {
      setErrorMessage(authStatus.reason || 'This track is not authorized for download.');
      return;
    }
    try {
      await downloadToAura(track);
    } catch (err: any) {
      if (err?.message !== 'Download cancelled by user' && err?.name !== 'AbortError') {
        setErrorMessage(err?.message || 'Download inside AURA failed');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
      onClick={closeDownloadModal}
    >
      <div
        className="relative w-full max-w-lg bg-[#141210] border border-white/[0.08] rounded-3xl p-6 shadow-2xl overflow-hidden flex flex-col gap-6 text-[#fbf6f1]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Ambient Top Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-24 bg-gradient-to-b from-[#f3c5a6]/10 to-transparent blur-2xl pointer-events-none" />

        {/* Modal Header */}
        <div className="flex items-center justify-between relative z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#251e1a] border border-[#f3c5a6]/20 flex items-center justify-center text-[#f3c5a6]">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">Download Audio</h2>
              <p className="text-xs text-[#8f867e]">Choose destination to store playable audio</p>
            </div>
          </div>
          <button
            onClick={closeDownloadModal}
            className="p-2 rounded-xl text-[#8f867e] hover:text-white hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Track Preview Card */}
        <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06] relative z-10">
          <img
            src={track.artworkUrl || track.artwork || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200'}
            alt={track.title}
            className="w-14 h-14 rounded-xl object-cover border border-white/10 shadow-md flex-shrink-0"
          />
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-white truncate">{track.title}</h3>
            <p className="text-xs text-[#c4b9af] truncate mt-0.5">{track.artist}</p>
            <div className="flex items-center gap-2 mt-1.5">
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#f3c5a6]/10 text-[#f3c5a6] border border-[#f3c5a6]/20">
                {track.codec || (track.id.startsWith('saavn_') ? '320 kbps AAC' : 'Standard Audio')}
              </span>
              {track.isLossless && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20 flex items-center gap-1">
                  <Sparkles className="w-2.5 h-2.5" /> Lossless
                </span>
              )}
            </div>
          </div>
        </div>

        {/* DRM / Authorization Warning */}
        {!authStatus.authorized && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-amber-400 mt-0.5" />
            <div>
              <p className="font-bold">Download Unavailable for this Source</p>
              <p className="text-[11px] text-amber-300/80 mt-0.5">{authStatus.reason}</p>
            </div>
          </div>
        )}

        {/* Error Feedback */}
        {errorMessage && (
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-300">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-400" />
            <p className="flex-1">{errorMessage}</p>
          </div>
        )}

        {/* Destination Options */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 relative z-10">
          {/* Destination 1: Inside AURA (Offline) */}
          <div
            className={`p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 relative overflow-hidden ${
              isAuraComplete
                ? 'bg-emerald-500/5 border-emerald-500/30'
                : 'bg-white/[0.02] border-white/[0.08] hover:border-[#f3c5a6]/40'
            }`}
          >
            <div className="flex items-start justify-between">
              <div className="w-10 h-10 rounded-xl bg-[#251e1a] border border-white/10 flex items-center justify-center text-[#f3c5a6]">
                <WifiOff className="w-5 h-5" />
              </div>
              {isAuraComplete ? (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3 h-3" /> Offline Ready
                </span>
              ) : isAuraDownloading ? (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-[#f3c5a6]">
                  <Loader2 className="w-3 h-3 animate-spin" /> {Math.round((auraRecord?.progress || 0) * 100)}%
                </span>
              ) : null}
            </div>

            <div>
              <h4 className="text-xs font-bold text-white">Available Offline</h4>
              <p className="text-[11px] text-[#8f867e] mt-1 leading-relaxed">
                Save directly inside AURA for zero-data listening without an internet connection.
              </p>
            </div>

            {isAuraDownloading && (
              <div className="flex flex-col gap-1.5">
                <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-[#f3c5a6] to-amber-400 h-full transition-all duration-200"
                    style={{ width: `${Math.round((auraRecord?.progress || 0) * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-[#8f867e]">
                  <span>
                    {formatBytes(auraRecord?.bytesTransferred)}
                    {auraRecord?.totalBytes ? ` / ${formatBytes(auraRecord.totalBytes)}` : ''}
                  </span>
                  {auraRecord?.downloadSpeedBps ? <span>{formatSpeed(auraRecord.downloadSpeedBps)}</span> : null}
                </div>
              </div>
            )}

            {isAuraDownloading ? (
              <button
                onClick={() => cancelDownload(track.id, 'aura')}
                className="w-full py-2 px-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 text-xs font-bold transition-all flex items-center justify-center gap-1.5"
              >
                <StopCircle className="w-3.5 h-3.5" /> Cancel Download
              </button>
            ) : (
              <button
                disabled={isAuraComplete || !authStatus.authorized}
                onClick={handleDownloadAura}
                className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  isAuraComplete
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 cursor-default'
                    : !authStatus.authorized
                    ? 'opacity-40 cursor-not-allowed bg-white/5 text-[#8f867e]'
                    : 'bg-[#251e1a] hover:bg-[#322822] text-[#f3c5a6] border border-[#f3c5a6]/30'
                }`}
              >
                {isAuraComplete ? 'Downloaded to AURA' : 'Keep Offline in AURA'}
              </button>
            )}
          </div>

          {/* Destination 2: Download to PC */}
          <div className="p-4 rounded-2xl border border-white/[0.08] hover:border-cyan-500/40 bg-white/[0.02] transition-all flex flex-col justify-between gap-3 relative overflow-hidden">
            <div className="flex items-start justify-between">
              <div className="w-10 h-10 rounded-xl bg-cyan-950/40 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
                <HardDrive className="w-5 h-5" />
              </div>
              {isPcDownloading && (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-cyan-400">
                  <Loader2 className="w-3 h-3 animate-spin" /> {Math.round((pcRecord?.progress || 0) * 100)}%
                </span>
              )}
            </div>

            <div>
              <h4 className="text-xs font-bold text-white">Download to PC</h4>
              <p className="text-[11px] text-[#8f867e] mt-1 leading-relaxed">
                Save audio file to your computer's Music or Downloads folder via system save dialog.
              </p>
            </div>

            {isPcDownloading && (
              <div className="flex flex-col gap-1.5">
                <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-cyan-400 to-blue-500 h-full transition-all duration-200"
                    style={{ width: `${Math.round((pcRecord?.progress || 0) * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-[#8f867e]">
                  <span>
                    {formatBytes(pcRecord?.bytesTransferred)}
                    {pcRecord?.totalBytes ? ` / ${formatBytes(pcRecord.totalBytes)}` : ''}
                  </span>
                  {pcRecord?.downloadSpeedBps ? <span>{formatSpeed(pcRecord.downloadSpeedBps)}</span> : null}
                </div>
              </div>
            )}

            {isPcDownloading ? (
              <button
                onClick={() => cancelDownload(track.id, 'pc')}
                className="w-full py-2 px-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 text-xs font-bold transition-all flex items-center justify-center gap-1.5"
              >
                <StopCircle className="w-3.5 h-3.5" /> Cancel Download
              </button>
            ) : (
              <button
                disabled={!authStatus.authorized}
                onClick={handleDownloadPC}
                className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  !authStatus.authorized
                    ? 'opacity-40 cursor-not-allowed bg-white/5 text-[#8f867e]'
                    : 'bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                }`}
              >
                Choose Folder & Save
              </button>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between text-[11px] text-[#8f867e] pt-2 border-t border-white/[0.06] relative z-10">
          <span>Source: {track.sourceType || (track as any).provider || 'AURA Stream Engine'}</span>
          <button
            onClick={closeDownloadModal}
            className="hover:text-white transition-colors underline underline-offset-2"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
