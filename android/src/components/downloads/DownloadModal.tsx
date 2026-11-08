import React, { useState } from 'react';
import { useDownloadStore } from '../../stores/useDownloadStore';
import {
  Download,
  WifiOff,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  X,
  Loader2,
  Sparkles,
  StopCircle,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { checkDownloadAuthorization } from '../../platform/downloads';

export const DownloadModal: React.FC = () => {
  const {
    selectedTrackForDownload,
    isDownloadModalOpen,
    closeDownloadModal,
    downloadToPhone,
    downloadToAura,
    cancelDownload,
    retryDownload,
    removeDownload,
    downloads,
  } = useDownloadStore();

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isDownloadModalOpen || !selectedTrackForDownload) return null;

  const track = selectedTrackForDownload;
  const auraRecord = downloads.find((d) => d.trackId === track.id && d.destination === 'aura');
  // Check either 'phone' or 'pc' record
  const phoneRecord = downloads.find((d) => d.trackId === track.id && (d.destination === 'phone' || d.destination === 'pc'));

  const isAuraComplete = auraRecord?.status === 'complete';
  const isAuraDownloading = auraRecord?.status === 'downloading' || auraRecord?.status === 'pending';
  const isAuraFailed = auraRecord?.status === 'failed';

  const isPhoneComplete = phoneRecord?.status === 'complete';
  const isPhoneDownloading = phoneRecord?.status === 'downloading' || phoneRecord?.status === 'pending';
  const isPhoneFailed = phoneRecord?.status === 'failed';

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

  const handleDownloadAura = async () => {
    setErrorMessage(null);
    if (!authStatus.authorized) {
      setErrorMessage(authStatus.reason || 'This track is not authorized for offline download.');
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

  const handleDownloadPhone = async () => {
    setErrorMessage(null);
    if (!authStatus.authorized) {
      setErrorMessage(authStatus.reason || 'This track is not authorized for phone download.');
      return;
    }
    try {
      await downloadToPhone(track);
    } catch (err: any) {
      if (err?.message !== 'Download cancelled by user' && err?.name !== 'AbortError') {
        setErrorMessage(err?.message || 'Download to Phone failed');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
      onClick={closeDownloadModal}
    >
      <div
        className="relative w-full sm:max-w-lg bg-[#121110] border-t sm:border border-white/[0.12] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl flex flex-col gap-4 text-[#fbf6f1] max-h-[90vh] overflow-y-auto overflow-x-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Pull Handle Indicator */}
        <div className="w-12 h-1 rounded-full bg-white/20 mx-auto -mt-1 mb-1 sm:hidden" />

        {/* Ambient Top Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-24 bg-gradient-to-b from-[#f3c5a6]/15 to-transparent blur-2xl pointer-events-none" />

        {/* Modal Header */}
        <div className="flex items-center justify-between relative z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#251e1a] border border-[#f3c5a6]/25 flex items-center justify-center text-[#f3c5a6]">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">Dual Download</h2>
              <p className="text-xs text-[#8f867e]">Select offline storage destination</p>
            </div>
          </div>
          <button
            onClick={closeDownloadModal}
            className="p-2 rounded-xl text-[#8f867e] hover:text-white hover:bg-white/5 transition-colors"
            aria-label="Close download options"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Track Preview Card */}
        <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-white/[0.04] border border-white/[0.08] relative z-10">
          <img
            src={track.artworkUrl || track.artwork || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200'}
            alt={track.title}
            className="w-14 h-14 rounded-xl object-cover border border-white/10 shadow-md flex-shrink-0"
          />
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-white truncate">{track.title}</h3>
            <p className="text-xs text-[#c4b9af] truncate mt-0.5">{track.artist}</p>
            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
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

        {/* Provider Authorization Warning */}
        {!authStatus.authorized && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-amber-400 mt-0.5" />
            <div>
              <p className="font-bold">Permanent Download Unavailable</p>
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

        {/* Exactly Two Primary Options */}
        <div className="flex flex-col gap-3 relative z-10">
          {/* OPTION A: Download in AURA — Offline Listening */}
          <div
            className={`p-4 rounded-2xl border transition-all flex flex-col gap-3 relative overflow-hidden ${
              isAuraComplete
                ? 'bg-emerald-500/5 border-emerald-500/30'
                : isAuraFailed
                ? 'bg-red-500/5 border-red-500/25'
                : 'bg-white/[0.03] border-white/[0.08] hover:border-[#f3c5a6]/40'
            }`}
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#251e1a] border border-[#f3c5a6]/20 flex items-center justify-center text-[#f3c5a6]">
                  <WifiOff className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Download in AURA — Offline Listening</h4>
                  <p className="text-xs text-[#8f867e] mt-0.5">
                    Saved in app storage. Playable in airplane mode with zero network.
                  </p>
                </div>
              </div>

              {isAuraComplete ? (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                </span>
              ) : isAuraDownloading ? (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-[#f3c5a6] shrink-0">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> {Math.round((auraRecord?.progress || 0) * 100)}%
                </span>
              ) : null}
            </div>

            {/* In-Flight Download Progress */}
            {isAuraDownloading && (
              <div className="flex flex-col gap-1.5 pt-1">
                <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-[#f3c5a6] to-amber-400 h-full transition-all duration-200"
                    style={{ width: `${Math.round((auraRecord?.progress || 0) * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono text-[#8f867e]">
                  <span>
                    {formatBytes(auraRecord?.bytesTransferred)}
                    {auraRecord?.totalBytes ? ` / ${formatBytes(auraRecord.totalBytes)}` : ''}
                  </span>
                  {auraRecord?.downloadSpeedBps ? <span>{formatSpeed(auraRecord.downloadSpeedBps)}</span> : null}
                </div>
              </div>
            )}

            {/* Error state */}
            {isAuraFailed && (
              <p className="text-xs text-red-300">
                Failed: {auraRecord?.error || 'Interrupted. Tap retry to restart.'}
              </p>
            )}

            {/* Actions */}
            <div className="flex items-center gap-2 pt-1">
              {isAuraDownloading ? (
                <button
                  onClick={() => cancelDownload(track.id, 'aura')}
                  className="w-full py-2.5 px-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 text-xs font-bold transition-all flex items-center justify-center gap-1.5"
                >
                  <StopCircle className="w-3.5 h-3.5" /> Cancel Download
                </button>
              ) : isAuraComplete ? (
                <div className="flex items-center gap-2 w-full">
                  <div className="flex-1 py-2 px-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Saved in AURA ({formatBytes(auraRecord?.fileSizeBytes)})
                  </div>
                  <button
                    onClick={() => removeDownload(track.id, 'aura')}
                    className="p-2 rounded-xl bg-white/[0.04] hover:bg-red-500/15 text-[#8f867e] hover:text-red-400 border border-white/[0.06] transition-colors"
                    title="Delete local file"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : isAuraFailed ? (
                <button
                  onClick={() => retryDownload(track.id, 'aura')}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#251e1a] hover:bg-[#322822] text-[#f3c5a6] border border-[#f3c5a6]/30 text-xs font-bold transition-all flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Retry Download
                </button>
              ) : (
                <button
                  disabled={!authStatus.authorized}
                  onClick={handleDownloadAura}
                  className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                    !authStatus.authorized
                      ? 'opacity-40 cursor-not-allowed bg-white/5 text-[#8f867e]'
                      : 'bg-[#f3c5a6] text-[#141210] hover:bg-[#fad7bf] shadow-md active:scale-[0.98]'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" /> Download in AURA
                </button>
              )}
            </div>
          </div>

          {/* OPTION B: Download to Phone */}
          <div
            className={`p-4 rounded-2xl border transition-all flex flex-col gap-3 relative overflow-hidden ${
              isPhoneComplete
                ? 'bg-cyan-500/5 border-cyan-500/30'
                : isPhoneFailed
                ? 'bg-red-500/5 border-red-500/25'
                : 'bg-white/[0.03] border-white/[0.08] hover:border-cyan-500/40'
            }`}
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-950/40 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Download to Phone</h4>
                  <p className="text-xs text-[#8f867e] mt-0.5">
                    Saves audio file to your phone's public Downloads folder.
                  </p>
                </div>
              </div>

              {isPhoneComplete ? (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded-full shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Saved
                </span>
              ) : isPhoneDownloading ? (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-cyan-400 shrink-0">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> {Math.round((phoneRecord?.progress || 0) * 100)}%
                </span>
              ) : null}
            </div>

            {/* In-Flight Download Progress */}
            {isPhoneDownloading && (
              <div className="flex flex-col gap-1.5 pt-1">
                <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-cyan-400 to-blue-500 h-full transition-all duration-200"
                    style={{ width: `${Math.round((phoneRecord?.progress || 0) * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono text-[#8f867e]">
                  <span>
                    {formatBytes(phoneRecord?.bytesTransferred)}
                    {phoneRecord?.totalBytes ? ` / ${formatBytes(phoneRecord.totalBytes)}` : ''}
                  </span>
                  {phoneRecord?.downloadSpeedBps ? <span>{formatSpeed(phoneRecord.downloadSpeedBps)}</span> : null}
                </div>
              </div>
            )}

            {/* Error state */}
            {isPhoneFailed && (
              <p className="text-xs text-red-300">
                Failed: {phoneRecord?.error || 'Interrupted. Tap retry to restart.'}
              </p>
            )}

            {/* Actions */}
            <div className="flex items-center gap-2 pt-1">
              {isPhoneDownloading ? (
                <button
                  onClick={() => cancelDownload(track.id, 'phone')}
                  className="w-full py-2.5 px-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 text-xs font-bold transition-all flex items-center justify-center gap-1.5"
                >
                  <StopCircle className="w-3.5 h-3.5" /> Cancel Download
                </button>
              ) : isPhoneComplete ? (
                <div className="flex items-center gap-2 w-full">
                  <div className="flex-1 py-2 px-3 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 text-xs font-semibold flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Available in phone's Files & Players
                  </div>
                  <button
                    onClick={() => removeDownload(track.id, (phoneRecord?.destination as any) || 'phone')}
                    className="p-2 rounded-xl bg-white/[0.04] hover:bg-red-500/15 text-[#8f867e] hover:text-red-400 border border-white/[0.06] transition-colors"
                    title="Remove from history"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : isPhoneFailed ? (
                <button
                  onClick={() => retryDownload(track.id, 'phone')}
                  className="w-full py-2.5 px-3 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-xs font-bold transition-all flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Retry Download
                </button>
              ) : (
                <button
                  disabled={!authStatus.authorized}
                  onClick={handleDownloadPhone}
                  className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                    !authStatus.authorized
                      ? 'opacity-40 cursor-not-allowed bg-white/5 text-[#8f867e]'
                      : 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 active:scale-[0.98]'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" /> Save to Phone
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between text-[11px] text-[#8f867e] pt-2 border-t border-white/[0.06] relative z-10">
          <span>Source: {track.sourceType || (track as any).provider || 'AURA Lossless & Streaming Engine'}</span>
          <button
            onClick={closeDownloadModal}
            className="hover:text-white transition-colors underline underline-offset-2"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
