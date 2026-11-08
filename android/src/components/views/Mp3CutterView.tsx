import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Scissors,
  Upload,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  HardDrive,
  Download,
  FolderOpen,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
  ExternalLink,
  RefreshCw,
  Repeat,
  Plus,
  Minus,
  X,
  Disc,
  Info,
} from 'lucide-react';
import {
  decodeAudioBytes,
  extractWaveformPeaks,
  trimAudio,
  formatTimeMs,
  parseTimeString,
  DecodedAudio,
  TrimResult,
} from '../../services/audioCutter.service';
import {
  pickAudioFiles,
  saveFileToPC,
  revealInFinder,
  readLocalAudioFile,
  checkFileExists,
} from '../../platform/filesystem';
import { useDownloadStore } from '../../stores/useDownloadStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { DownloadRecord } from '../../platform/downloads';
import { isTauri } from '../../platform/platform';

export const Mp3CutterView: React.FC = () => {
  const { downloads, loadDownloads } = useDownloadStore();

  // Audio source state
  const [sourceFilename, setSourceFilename] = useState<string | null>(null);
  const [rawAudioBytes, setRawAudioBytes] = useState<Uint8Array | null>(null);
  const [decodedAudio, setDecodedAudio] = useState<DecodedAudio | null>(null);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [isDecoding, setIsDecoding] = useState(false);
  const [decodeError, setDecodeError] = useState<string | null>(null);

  // Time boundaries (in seconds)
  const [startTime, setStartTime] = useState<number>(0);
  const [endTime, setEndTime] = useState<number>(0);
  const [startTimeInput, setStartTimeInput] = useState<string>('00:00.000');
  const [endTimeInput, setEndTimeInput] = useState<string>('00:00.000');

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isAuditioning, setIsAuditioning] = useState(false);
  const [loopAudition, setLoopAudition] = useState(false);
  const [currentTime, setCurrentTime] = useState<number>(0);

  // Export settings
  const [cutMode, setCutMode] = useState<'auto' | 'stream_copy' | 're_encode'>('auto');
  const [bitrateKbps, setBitrateKbps] = useState<number>(320);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportResult, setExportResult] = useState<{
    savedPath: string;
    result: TrimResult;
  } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Modal for picking from existing downloads
  const [showDownloadsPicker, setShowDownloadsPicker] = useState(false);

  // Notice for stream-only tracks that cannot be directly cut without downloading
  const [streamOnlyNotice, setStreamOnlyNotice] = useState<{
    title: string;
    artist: string;
  } | null>(null);

  // Canvas & Audio element refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const playbackUrlRef = useRef<string | null>(null);
  const isDraggingHandleRef = useRef<'start' | 'end' | null>(null);

  useEffect(() => {
    loadDownloads();
  }, [loadDownloads]);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      if (playbackUrlRef.current) {
        URL.revokeObjectURL(playbackUrlRef.current);
      }
    };
  }, []);

  // ---------------------------------------------------------------------------
  // Load and decode an audio buffer
  // ---------------------------------------------------------------------------
  const loadAudioData = useCallback(async (bytes: Uint8Array, filename: string) => {
    setIsDecoding(true);
    setDecodeError(null);
    setExportResult(null);
    setExportError(null);
    setIsPlaying(false);
    setIsAuditioning(false);

    try {
      const decoded = await decodeAudioBytes(bytes, filename);
      const peaks = extractWaveformPeaks(decoded.audioBuffer, 220);

      setSourceFilename(filename);
      setRawAudioBytes(bytes);
      setDecodedAudio(decoded);
      setWaveformPeaks(peaks);

      // Default boundaries: full track or 30s preview
      const initialStart = 0;
      const initialEnd = Math.min(30, decoded.metadata.duration);

      setStartTime(initialStart);
      setEndTime(initialEnd);
      setStartTimeInput(formatTimeMs(initialStart));
      setEndTimeInput(formatTimeMs(initialEnd));
      setCurrentTime(0);

      // Create playback audio element source
      if (playbackUrlRef.current) {
        URL.revokeObjectURL(playbackUrlRef.current);
      }
      const isMp3 = filename.toLowerCase().endsWith('.mp3');
      const isWav = filename.toLowerCase().endsWith('.wav');
      const mime = isMp3 ? 'audio/mpeg' : isWav ? 'audio/wav' : 'audio/mp4';
      const blob = new Blob([bytes], { type: mime });
      const url = URL.createObjectURL(blob);
      playbackUrlRef.current = url;

      if (audioElementRef.current) {
        audioElementRef.current.src = url;
        audioElementRef.current.currentTime = 0;
      }
    } catch (err: any) {
      console.error('Failed to decode audio file:', err);
      setDecodeError(err?.message || 'Failed to decode audio file');
    } finally {
      setIsDecoding(false);
    }
  }, []);

  // Native File Picker handler
  const handlePickLocalFile = async () => {
    try {
      setDecodeError(null);
      const picked = await pickAudioFiles({
        multiple: false,
        filters: [
          {
            name: 'All Supported Audio Files (*.mp3, *.wav, *.flac, *.m4a, *.aac, *.ogg, *.opus)',
            extensions: ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'aiff'],
          },
          {
            name: 'MP3 Audio (*.mp3)',
            extensions: ['mp3'],
          },
          {
            name: 'WAV Audio (*.wav)',
            extensions: ['wav'],
          },
          {
            name: 'FLAC Audio (*.flac)',
            extensions: ['flac'],
          },
          {
            name: 'All Files (*.*)',
            extensions: ['*'],
          },
        ],
      });
      // User cancelled dialog - no error should be displayed
      if (!picked || picked.length === 0) return;

      const fileItem = picked[0];
      let bytes: Uint8Array;

      if (fileItem.file) {
        bytes = new Uint8Array(await fileItem.file.arrayBuffer());
      } else if (fileItem.path) {
        bytes = await readLocalAudioFile(fileItem.path);
      } else {
        throw new Error('Could not read selected audio file data');
      }

      await loadAudioData(bytes, fileItem.name);
    } catch (err: any) {
      console.error('File pick error:', err);
      setDecodeError(err?.message || 'Could not load selected audio file');
    }
  };

  // Load from existing offline downloads
  const handleSelectDownloadedTrack = async (record: DownloadRecord) => {
    setShowDownloadsPicker(false);
    if (!record.localPath) {
      setDecodeError('Selected download record does not have a local file path');
      return;
    }

    try {
      const exists = await checkFileExists(record.localPath);
      if (!exists) {
        setDecodeError(`Downloaded file missing or deleted from disk at ${record.localPath}`);
        await loadDownloads();
        return;
      }

      const bytes = await readLocalAudioFile(record.localPath);
      const ext = record.codec?.toLowerCase() === 'flac' ? 'flac' : 'mp3';
      const defaultName = `${record.trackArtist} - ${record.trackTitle}.${ext}`;
      await loadAudioData(bytes, defaultName);
    } catch (err: any) {
      setDecodeError(err?.message || 'Failed to load downloaded track');
    }
  };

  // Cut currently playing track in AURA
  const handleUseCurrentTrack = async () => {
    setDecodeError(null);
    setExportError(null);
    const audioStore = useAudioStore.getState();
    const currentTrack = audioStore.currentTrack;

    if (!currentTrack) {
      setDecodeError('No track is currently playing in AURA. Play a song or open an audio file to start editing.');
      return;
    }

    try {
      setIsDecoding(true);

      // Case 1: In-memory file blob (e.g. from local studio or browser upload)
      if (currentTrack.fileBlob) {
        const bytes = new Uint8Array(await currentTrack.fileBlob.arrayBuffer());
        const ext = (currentTrack.container || currentTrack.codec || 'mp3').toLowerCase();
        const filename = `${currentTrack.artist} - ${currentTrack.title}.${ext}`;
        await loadAudioData(bytes, filename);
        return;
      }

      // Case 2: Track is in AURA Downloads (offline storage)
      const offlineRecord = downloads.find(
        (d) =>
          (d.trackId === currentTrack.id || d.id.startsWith(currentTrack.id)) &&
          d.status === 'complete' &&
          d.localPath
      );

      if (offlineRecord && offlineRecord.localPath) {
        const exists = await checkFileExists(offlineRecord.localPath);
        if (exists) {
          const bytes = await readLocalAudioFile(offlineRecord.localPath);
          const ext = offlineRecord.codec?.toLowerCase() === 'flac' ? 'flac' : 'mp3';
          const filename = `${offlineRecord.trackArtist} - ${offlineRecord.trackTitle}.${ext}`;
          await loadAudioData(bytes, filename);
          return;
        } else {
          console.warn('[handleUseCurrentTrack] Download record exists but file is missing on disk:', offlineRecord.localPath);
        }
      }

      // Case 3: Local music file on device with accessible path
      if (currentTrack.isLocal || currentTrack.id.startsWith('local-')) {
        if (currentTrack.audioUrl && (currentTrack.audioUrl.startsWith('blob:') || currentTrack.audioUrl.startsWith('http'))) {
          const bytes = await readLocalAudioFile(currentTrack.audioUrl);
          const ext = (currentTrack.container || currentTrack.codec || 'mp3').toLowerCase();
          const filename = `${currentTrack.artist} - ${currentTrack.title}.${ext}`;
          await loadAudioData(bytes, filename);
          return;
        } else if (currentTrack.audioUrl) {
          const exists = await checkFileExists(currentTrack.audioUrl);
          if (exists) {
            const bytes = await readLocalAudioFile(currentTrack.audioUrl);
            const ext = (currentTrack.container || currentTrack.codec || 'mp3').toLowerCase();
            const filename = `${currentTrack.artist} - ${currentTrack.title}.${ext}`;
            await loadAudioData(bytes, filename);
            return;
          }
        }
      }

      // Case 4: Streamed track from an online provider (Saavn, iTunes, Jamendo, etc.)
      setIsDecoding(false);
      setStreamOnlyNotice({
        title: currentTrack.title,
        artist: currentTrack.artist,
      });
    } catch (err: any) {
      console.error('Failed to load current track:', err);
      setDecodeError(err?.message || 'Could not load current playing track into audio cutter');
    } finally {
      setIsDecoding(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Waveform Canvas Rendering
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !decodedAudio || waveformPeaks.length === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    const duration = decodedAudio.metadata.duration;

    ctx.clearRect(0, 0, width, height);

    // Calculate selection coordinates
    const startX = (startTime / duration) * width;
    const endX = (endTime / duration) * width;
    const playheadX = (currentTime / duration) * width;

    // 1. Dimmed background for unselected regions
    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.fillRect(0, 0, width, height);

    // 2. Selected Region Highlight Glow
    const gradient = ctx.createLinearGradient(startX, 0, endX, 0);
    gradient.addColorStop(0, 'rgba(243, 197, 166, 0.18)');
    gradient.addColorStop(1, 'rgba(243, 197, 166, 0.12)');
    ctx.fillStyle = gradient;
    ctx.fillRect(startX, 0, Math.max(1, endX - startX), height);

    // 3. Draw Waveform Bars
    const totalBars = waveformPeaks.length;
    const barWidth = Math.max(1.5, width / totalBars - 1.5);
    const midY = height / 2;

    for (let i = 0; i < totalBars; i++) {
      const barX = (i / totalBars) * width;
      const barHeight = waveformPeaks[i] * (height * 0.42);

      const isInsideCut = barX >= startX && barX <= endX;

      if (isInsideCut) {
        // Highlighted gold/peach bars for selected cut
        ctx.fillStyle = '#f3c5a6';
      } else {
        // Dimmed muted bars for unselected audio
        ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
      }

      // Draw rounded symmetric waveform bar
      ctx.beginPath();
      ctx.roundRect(barX, midY - barHeight, barWidth, barHeight * 2, 2);
      ctx.fill();
    }

    // 4. Selection Boundary Lines & Handles
    // Start Boundary
    ctx.strokeStyle = '#f3c5a6';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(startX, 0);
    ctx.lineTo(startX, height);
    ctx.stroke();

    // Start Handle (Flag/Grip)
    ctx.fillStyle = '#f3c5a6';
    ctx.beginPath();
    ctx.arc(startX, 12, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(startX, height - 12, 6, 0, Math.PI * 2);
    ctx.fill();

    // End Boundary
    ctx.strokeStyle = '#f3c5a6';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(endX, 0);
    ctx.lineTo(endX, height);
    ctx.stroke();

    // End Handle (Flag/Grip)
    ctx.fillStyle = '#f3c5a6';
    ctx.beginPath();
    ctx.arc(endX, 12, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(endX, height - 12, 6, 0, Math.PI * 2);
    ctx.fill();

    // 5. Playhead Line
    if (currentTime > 0) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.shadowColor = 'rgba(255, 255, 255, 0.8)';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(playheadX, 0);
      ctx.lineTo(playheadX, height);
      ctx.stroke();
      ctx.shadowBlur = 0; // reset
    }
  }, [decodedAudio, waveformPeaks, startTime, endTime, currentTime]);

  // ---------------------------------------------------------------------------
  // Canvas Mouse & Drag Interactions
  // ---------------------------------------------------------------------------
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current || !decodedAudio) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = clickX / rect.width;
    const clickSec = Math.max(0, Math.min(ratio * decodedAudio.metadata.duration, decodedAudio.metadata.duration));

    const duration = decodedAudio.metadata.duration;
    const startX = (startTime / duration) * rect.width;
    const endX = (endTime / duration) * rect.width;

    // Hit test handles (within 12px)
    if (Math.abs(clickX - startX) <= 12) {
      isDraggingHandleRef.current = 'start';
    } else if (Math.abs(clickX - endX) <= 12) {
      isDraggingHandleRef.current = 'end';
    } else {
      // Seek playhead directly
      setCurrentTime(clickSec);
      if (audioElementRef.current) {
        audioElementRef.current.currentTime = clickSec;
      }
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current || !decodedAudio || !isDraggingHandleRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const moveX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const moveSec = (moveX / rect.width) * decodedAudio.metadata.duration;

    if (isDraggingHandleRef.current === 'start') {
      const clampedStart = Math.max(0, Math.min(moveSec, endTime - 0.05));
      setStartTime(clampedStart);
      setStartTimeInput(formatTimeMs(clampedStart));
    } else if (isDraggingHandleRef.current === 'end') {
      const clampedEnd = Math.min(decodedAudio.metadata.duration, Math.max(moveSec, startTime + 0.05));
      setEndTime(clampedEnd);
      setEndTimeInput(formatTimeMs(clampedEnd));
    }
  };

  const handleCanvasMouseUp = () => {
    isDraggingHandleRef.current = null;
  };

  // ---------------------------------------------------------------------------
  // Playback & Audition Controls
  // ---------------------------------------------------------------------------
  const togglePlayWhole = () => {
    const audio = audioElementRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      setIsAuditioning(false);
    } else {
      setIsAuditioning(false);
      audio.play().then(() => setIsPlaying(true)).catch(console.error);
    }
  };

  const startAudition = () => {
    const audio = audioElementRef.current;
    if (!audio) return;

    audio.currentTime = startTime;
    setCurrentTime(startTime);
    setIsAuditioning(true);
    setIsPlaying(true);
    audio.play().catch(console.error);
  };

  const stopPlayback = () => {
    const audio = audioElementRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = startTime;
    }
    setIsPlaying(false);
    setIsAuditioning(false);
    setCurrentTime(startTime);
  };

  const handleAudioTimeUpdate = () => {
    const audio = audioElementRef.current;
    if (!audio) return;

    setCurrentTime(audio.currentTime);

    // If auditioning, stop or loop when hitting endTime
    if (isAuditioning && audio.currentTime >= endTime) {
      if (loopAudition) {
        audio.currentTime = startTime;
        audio.play().catch(() => {});
      } else {
        audio.pause();
        setIsPlaying(false);
        setIsAuditioning(false);
        audio.currentTime = startTime;
        setCurrentTime(startTime);
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Timestamp Field Handlers & Micro-Adjusters
  // ---------------------------------------------------------------------------
  const handleStartTimeInputChange = (val: string) => {
    setStartTimeInput(val);
    const parsed = parseTimeString(val);
    if (parsed !== null && decodedAudio) {
      const clamped = Math.max(0, Math.min(parsed, endTime - 0.05));
      setStartTime(clamped);
    }
  };

  const handleEndTimeInputChange = (val: string) => {
    setEndTimeInput(val);
    const parsed = parseTimeString(val);
    if (parsed !== null && decodedAudio) {
      const clamped = Math.min(decodedAudio.metadata.duration, Math.max(parsed, startTime + 0.05));
      setEndTime(clamped);
    }
  };

  const adjustStart = (deltaSec: number) => {
    if (!decodedAudio) return;
    const updated = Math.max(0, Math.min(startTime + deltaSec, endTime - 0.05));
    setStartTime(updated);
    setStartTimeInput(formatTimeMs(updated));
  };

  const adjustEnd = (deltaSec: number) => {
    if (!decodedAudio) return;
    const updated = Math.min(decodedAudio.metadata.duration, Math.max(endTime + deltaSec, startTime + 0.05));
    setEndTime(updated);
    setEndTimeInput(formatTimeMs(updated));
  };

  const setStartToPlayhead = () => {
    if (!decodedAudio) return;
    const updated = Math.max(0, Math.min(currentTime, endTime - 0.05));
    setStartTime(updated);
    setStartTimeInput(formatTimeMs(updated));
  };

  const setEndToPlayhead = () => {
    if (!decodedAudio) return;
    const updated = Math.min(decodedAudio.metadata.duration, Math.max(currentTime, startTime + 0.05));
    setEndTime(updated);
    setEndTimeInput(formatTimeMs(updated));
  };

  // ---------------------------------------------------------------------------
  // Audio Trimming & Export Execution
  // ---------------------------------------------------------------------------
  const handleExportMp3 = async () => {
    if (!rawAudioBytes || !decodedAudio || !sourceFilename) return;

    setIsExporting(true);
    setExportProgress(0.05);
    setExportError(null);
    setExportResult(null);

    try {
      // 1. Execute Trim
      const trimRes = await trimAudio(rawAudioBytes, decodedAudio, {
        startSec: startTime,
        endSec: endTime,
        mode: cutMode,
        bitrateKbps,
        onProgress: (p) => setExportProgress(p),
      });

      // 2. Prompt user for target file path via native save dialog
      const baseClean = sourceFilename.replace(/\.[^/.]+$/, '');
      const defaultName = `${baseClean}_cut`;

      const savedPath = await saveFileToPC(
        defaultName,
        trimRes.data,
        'mp3',
        'Save Audio Cut'
      );

      if (!savedPath) {
        // User cancelled dialog without error
        setIsExporting(false);
        setExportProgress(0);
        return;
      }

      setExportResult({
        savedPath,
        result: trimRes,
      });
    } catch (err: any) {
      console.error('Export MP3 error:', err);
      setExportError(err?.message || 'Failed to export trimmed MP3');
    } finally {
      setIsExporting(false);
      setExportProgress(0);
    }
  };

  // Reset cutter state
  const handleResetCutter = () => {
    if (audioElementRef.current) {
      audioElementRef.current.pause();
    }
    setSourceFilename(null);
    setRawAudioBytes(null);
    setDecodedAudio(null);
    setWaveformPeaks([]);
    setExportResult(null);
    setExportError(null);
    setDecodeError(null);
  };

  const cutDuration = Math.max(0, endTime - startTime);
  const completedDownloads = downloads.filter((d) => d.status === 'complete' && d.localPath);

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-6 pb-36 animate-in fade-in duration-300">
      {/* Hidden audio element for editor preview & audition */}
      <audio
        ref={audioElementRef}
        onTimeUpdate={handleAudioTimeUpdate}
        onEnded={() => {
          setIsPlaying(false);
          setIsAuditioning(false);
        }}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-white tracking-tight flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#251e1a] border border-[#f3c5a6]/30 flex items-center justify-center text-[#f3c5a6]">
              <Scissors className="w-5 h-5" />
            </div>
            MP3 Studio Cutter
          </h1>
          <p className="text-xs text-[#8f867e] mt-1">
            Precision frame-accurate stream-copy & 320kbps high-fidelity audio trimmer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {sourceFilename && (
            <button
              onClick={handleResetCutter}
              className="px-3.5 py-2 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] text-[#c4b9af] hover:text-white border border-white/[0.06] text-xs font-bold transition-all"
            >
              Close Track
            </button>
          )}

          <button
            onClick={handleUseCurrentTrack}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] text-[#fbf6f1] border border-white/[0.08] text-xs font-bold transition-all hover:scale-105"
            title="Load the song currently playing in AURA into the editor"
          >
            <Disc className="w-4 h-4 text-[#f3c5a6]" />
            Use Current Track
          </button>

          <button
            onClick={() => setShowDownloadsPicker(true)}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] text-[#fbf6f1] border border-white/[0.08] text-xs font-bold transition-all hover:scale-105"
          >
            <Download className="w-4 h-4 text-[#f3c5a6]" />
            From Downloads ({completedDownloads.length})
          </button>

          <button
            onClick={handlePickLocalFile}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#251e1a] hover:bg-[#322822] text-[#f3c5a6] border border-[#f3c5a6]/30 text-xs font-bold transition-all shadow-md hover:scale-105"
          >
            <Upload className="w-4 h-4" />
            Open Audio File
          </button>
        </div>
      </div>

      {/* Decode or Export Error Display */}
      {(decodeError || exportError) && (
        <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-xs text-red-300 animate-in fade-in duration-200">
          <div className="flex items-center gap-3 min-w-0">
            <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0" />
            <p className="flex-1 font-medium">{decodeError || exportError}</p>
          </div>
          <button
            onClick={() => {
              setDecodeError(null);
              setExportError(null);
            }}
            className="p-1 rounded text-red-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Decoding Loader */}
      {isDecoding && (
        <div className="flex flex-col items-center justify-center p-16 rounded-3xl bg-white/[0.02] border border-white/[0.06] gap-3">
          <Loader2 className="w-8 h-8 text-[#f3c5a6] animate-spin" />
          <p className="text-sm font-bold text-white">Decoding Audio & Generating Waveform...</p>
          <p className="text-xs text-[#8f867e]">Analyzing PCM samples for frame-accurate editing</p>
        </div>
      )}

      {/* Main Cutter Interface */}
      {decodedAudio && !isDecoding && (
        <div className="flex flex-col gap-6">
          {/* Track Info Strip */}
          <div className="flex flex-wrap items-center justify-between p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06] gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-300 flex-shrink-0">
                <Scissors className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate max-w-md">{sourceFilename}</h3>
                <div className="flex items-center gap-2.5 text-xs text-[#8f867e] mt-0.5">
                  <span className="font-mono">{formatTimeMs(decodedAudio.metadata.duration)}</span>
                  <span>•</span>
                  <span>{decodedAudio.metadata.format}</span>
                  <span>•</span>
                  <span>{(decodedAudio.metadata.sizeBytes / (1024 * 1024)).toFixed(2)} MB</span>
                  <span>•</span>
                  <span>{decodedAudio.metadata.sampleRate} Hz</span>
                </div>
              </div>
            </div>

            {/* Selected Duration Badge */}
            <div className="flex items-center gap-3">
              <div className="flex flex-col items-end text-right">
                <span className="text-[11px] text-[#8f867e] uppercase tracking-wider font-semibold">
                  Selection Duration
                </span>
                <span className="text-base font-mono font-black text-[#f3c5a6]">
                  {formatTimeMs(cutDuration)}
                </span>
              </div>
            </div>
          </div>

          {/* Waveform Screen */}
          <div className="relative flex flex-col p-6 rounded-3xl bg-[#141210] border border-white/[0.08] shadow-2xl gap-4 select-none">
            {/* Top Toolbar: Time markers */}
            <div className="flex items-center justify-between text-xs font-mono text-[#8f867e] px-1">
              <span>00:00.000</span>
              <span className="text-white font-bold">
                Playhead: {formatTimeMs(currentTime)}
              </span>
              <span>{formatTimeMs(decodedAudio.metadata.duration)}</span>
            </div>

            {/* Interactive Canvas */}
            <div className="relative w-full h-44 rounded-2xl overflow-hidden bg-black/40 border border-white/[0.06] cursor-crosshair">
              <canvas
                ref={canvasRef}
                width={1000}
                height={176}
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={handleCanvasMouseUp}
                className="w-full h-full"
              />
            </div>

            {/* Audition & Playback Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/[0.06]">
              {/* Left: Playback Controls */}
              <div className="flex items-center gap-2">
                <button
                  onClick={togglePlayWhole}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-white text-xs font-bold transition-all"
                  title="Play/Pause full track"
                >
                  {isPlaying && !isAuditioning ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )}
                  <span>{isPlaying && !isAuditioning ? 'Pause' : 'Play Full'}</span>
                </button>

                <button
                  onClick={startAudition}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#251e1a] hover:bg-[#322822] text-[#f3c5a6] border border-[#f3c5a6]/30 text-xs font-bold transition-all shadow-md hover:scale-105"
                  title="Audition only the selected cut segment"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Audition Selection</span>
                </button>

                <button
                  onClick={stopPlayback}
                  className="p-2 rounded-xl text-[#8f867e] hover:text-white hover:bg-white/5 transition-colors"
                  title="Stop playback"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <button
                  onClick={() => setLoopAudition(!loopAudition)}
                  className={`p-2 rounded-xl transition-all ${
                    loopAudition
                      ? 'bg-[#f3c5a6]/20 text-[#f3c5a6] border border-[#f3c5a6]/40'
                      : 'text-[#8f867e] hover:text-white hover:bg-white/5'
                  }`}
                  title={loopAudition ? 'Loop Audition Enabled' : 'Loop Audition Disabled'}
                >
                  <Repeat className="w-4 h-4" />
                </button>
              </div>

              {/* Right: Quick Playhead Markers */}
              <div className="flex items-center gap-2 text-xs">
                <button
                  onClick={setStartToPlayhead}
                  className="px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] text-[#c4b9af] hover:text-white border border-white/[0.06] transition-colors"
                >
                  Set Start to Playhead
                </button>
                <button
                  onClick={setEndToPlayhead}
                  className="px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] text-[#c4b9af] hover:text-white border border-white/[0.06] transition-colors"
                >
                  Set End to Playhead
                </button>
              </div>
            </div>
          </div>

          {/* Timestamp Precision Adjusters Card */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Start Timestamp Card */}
            <div className="p-5 rounded-3xl bg-[#141210] border border-white/[0.08] flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider">Start Point</span>
                <span className="text-xs font-mono text-[#f3c5a6]">{startTime.toFixed(3)}s</span>
              </div>

              <input
                type="text"
                value={startTimeInput}
                onChange={(e) => handleStartTimeInputChange(e.target.value)}
                placeholder="00:00.000"
                className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-white font-mono text-sm focus:outline-none focus:border-[#f3c5a6]"
              />

              <div className="flex items-center justify-between gap-1.5 pt-1">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => adjustStart(-1)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono text-[#c4b9af]"
                  >
                    -1s
                  </button>
                  <button
                    onClick={() => adjustStart(-0.1)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono text-[#c4b9af]"
                  >
                    -100ms
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => adjustStart(0.1)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono text-[#c4b9af]"
                  >
                    +100ms
                  </button>
                  <button
                    onClick={() => adjustStart(1)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono text-[#c4b9af]"
                  >
                    +1s
                  </button>
                </div>
              </div>
            </div>

            {/* End Timestamp Card */}
            <div className="p-5 rounded-3xl bg-[#141210] border border-white/[0.08] flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider">End Point</span>
                <span className="text-xs font-mono text-[#f3c5a6]">{endTime.toFixed(3)}s</span>
              </div>

              <input
                type="text"
                value={endTimeInput}
                onChange={(e) => handleEndTimeInputChange(e.target.value)}
                placeholder="00:00.000"
                className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-white font-mono text-sm focus:outline-none focus:border-[#f3c5a6]"
              />

              <div className="flex items-center justify-between gap-1.5 pt-1">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => adjustEnd(-1)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono text-[#c4b9af]"
                  >
                    -1s
                  </button>
                  <button
                    onClick={() => adjustEnd(-0.1)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono text-[#c4b9af]"
                  >
                    -100ms
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => adjustEnd(0.1)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono text-[#c4b9af]"
                  >
                    +100ms
                  </button>
                  <button
                    onClick={() => adjustEnd(1)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono text-[#c4b9af]"
                  >
                    +1s
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Export Settings & Action Panel */}
          <div className="p-6 rounded-3xl bg-[#141210] border border-white/[0.08] flex flex-col gap-5 shadow-2xl">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-white">Export Segment</h3>
                <p className="text-xs text-[#8f867e] mt-0.5">
                  Choose cut processing mode and save as high-quality MP3 audio file.
                </p>
              </div>

              {/* Mode Selection */}
              <div className="flex items-center gap-2 p-1 rounded-2xl bg-black/40 border border-white/[0.06]">
                <button
                  onClick={() => setCutMode('auto')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    cutMode === 'auto'
                      ? 'bg-[#251e1a] text-[#f3c5a6] border border-[#f3c5a6]/30'
                      : 'text-[#8f867e] hover:text-white'
                  }`}
                  title="Auto: stream copy if MP3, else 320kbps re-encode"
                >
                  Auto
                </button>
                <button
                  onClick={() => setCutMode('stream_copy')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    cutMode === 'stream_copy'
                      ? 'bg-[#251e1a] text-[#f3c5a6] border border-[#f3c5a6]/30'
                      : 'text-[#8f867e] hover:text-white'
                  }`}
                  title="Bit-perfect MP3 frame slice without re-encoding quality loss"
                >
                  Stream Copy (Lossless)
                </button>
                <button
                  onClick={() => setCutMode('re_encode')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    cutMode === 're_encode'
                      ? 'bg-[#251e1a] text-[#f3c5a6] border border-[#f3c5a6]/30'
                      : 'text-[#8f867e] hover:text-white'
                  }`}
                  title="Sub-millisecond sample precision re-encoded via LAME"
                >
                  LAME Re-encode
                </button>
              </div>
            </div>

            {/* Bitrate Selector for Re-encode */}
            {cutMode !== 'stream_copy' && (
              <div className="flex items-center justify-between text-xs pt-1 border-t border-white/[0.04]">
                <span className="text-[#8f867e]">Encoding Quality Target:</span>
                <div className="flex items-center gap-2">
                  {[128, 192, 256, 320].map((kbps) => (
                    <button
                      key={kbps}
                      onClick={() => setBitrateKbps(kbps)}
                      className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold transition-all ${
                        bitrateKbps === kbps
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          : 'bg-white/[0.03] text-[#8f867e] hover:text-white'
                      }`}
                    >
                      {kbps} kbps
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Progress Bar during Export */}
            {isExporting && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs text-[#f3c5a6] font-mono">
                  <span>Trimming & Encoding Audio...</span>
                  <span>{Math.round(exportProgress * 100)}%</span>
                </div>
                <div className="w-full bg-white/10 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-[#f3c5a6] to-amber-400 h-full transition-all duration-150"
                    style={{ width: `${Math.round(exportProgress * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Export Trigger Button */}
            <button
              disabled={isExporting || cutDuration <= 0}
              onClick={handleExportMp3}
              className={`w-full py-3.5 px-6 rounded-2xl text-sm font-bold transition-all flex items-center justify-center gap-2 shadow-lg ${
                isExporting
                  ? 'bg-white/10 text-white/50 cursor-not-allowed'
                  : 'bg-gradient-to-r from-[#f3c5a6] to-amber-400 text-black hover:opacity-95 hover:scale-[1.01]'
              }`}
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-black" />
                  <span>Processing Audio...</span>
                </>
              ) : (
                <>
                  <Scissors className="w-4 h-4" />
                  <span>Export Trimmed MP3 ({formatTimeMs(cutDuration)})</span>
                </>
              )}
            </button>
          </div>

          {/* Export Success Modal / Card */}
          {exportResult && (
            <div className="p-6 rounded-3xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col gap-4 animate-in fade-in duration-200">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-white">Audio Cut Exported Successfully!</h4>
                    <p className="text-xs text-emerald-300/80 mt-0.5">
                      Verified playable MP3 file written to disk.
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setExportResult(null)}
                  className="p-1 rounded text-[#8f867e] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* File Specs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-2xl bg-black/30 border border-white/5 text-xs">
                <div>
                  <span className="text-[10px] text-[#8f867e] block">Length</span>
                  <span className="font-mono font-bold text-white">
                    {formatTimeMs(exportResult.result.duration)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[#8f867e] block">File Size</span>
                  <span className="font-mono font-bold text-white">
                    {(exportResult.result.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-[10px] text-[#8f867e] block">Mode</span>
                  <span className="font-bold text-emerald-300 truncate block">
                    {exportResult.result.modeDescription}
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-between pt-1">
                <p className="text-xs font-mono text-[#8f867e] truncate max-w-sm">
                  {exportResult.savedPath}
                </p>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => revealInFinder(exportResult.savedPath)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white text-xs font-bold transition-all"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Open Output Location
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Empty State: Prompt to Open a File */}
      {!decodedAudio && !isDecoding && (
        <div className="flex flex-col items-center justify-center p-20 rounded-3xl bg-white/[0.01] border border-white/[0.06] text-center gap-4">
          <div className="w-16 h-16 rounded-3xl bg-[#251e1a] border border-[#f3c5a6]/30 flex items-center justify-center text-[#f3c5a6] shadow-xl">
            <Scissors className="w-8 h-8" />
          </div>

          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">No Audio File Loaded</h2>
            <p className="text-xs text-[#8f867e] max-w-md mt-1 leading-relaxed">
              Open an MP3 or audio file from your computer, or choose from your completed offline
              AURA downloads to start cutting.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
            <button
              onClick={handlePickLocalFile}
              className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#f3c5a6] to-amber-400 text-black text-xs font-bold hover:scale-105 transition-transform shadow-md"
            >
              <Upload className="w-4 h-4" />
              Open Audio File
            </button>

            <button
              onClick={handleUseCurrentTrack}
              className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#251e1a] hover:bg-[#322822] text-[#f3c5a6] border border-[#f3c5a6]/30 text-xs font-bold transition-all shadow-md hover:scale-105"
            >
              <Disc className="w-4 h-4" />
              Use Current Track
            </button>

            {completedDownloads.length > 0 && (
              <button
                onClick={() => setShowDownloadsPicker(true)}
                className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] text-white border border-white/10 text-xs font-bold transition-all"
              >
                <Download className="w-4 h-4 text-[#f3c5a6]" />
                Pick from Downloads ({completedDownloads.length})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Downloads Picker Modal */}
      {showDownloadsPicker && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setShowDownloadsPicker(false)}
        >
          <div
            className="w-full max-w-lg bg-[#141210] border border-white/[0.08] rounded-3xl p-6 shadow-2xl flex flex-col gap-4 text-[#fbf6f1] max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
              <div className="flex items-center gap-2.5">
                <Download className="w-4 h-4 text-[#f3c5a6]" />
                <h3 className="text-sm font-bold text-white">Select from Completed Downloads</h3>
              </div>
              <button
                onClick={() => setShowDownloadsPicker(false)}
                className="p-1 rounded-lg text-[#8f867e] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-2 overflow-y-auto pr-1">
              {completedDownloads.length > 0 ? (
                completedDownloads.map((d) => (
                  <div
                    key={d.id}
                    onClick={() => handleSelectDownloadedTrack(d)}
                    className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.02] hover:bg-white/[0.06] border border-white/[0.04] cursor-pointer group transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={d.artwork || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100'}
                        alt={d.trackTitle}
                        className="w-10 h-10 rounded-xl object-cover border border-white/10 flex-shrink-0"
                      />
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-white group-hover:text-[#f3c5a6] truncate">
                          {d.trackTitle}
                        </h4>
                        <p className="text-[11px] text-[#8f867e] truncate mt-0.5">
                          {d.trackArtist} • {d.codec || 'Audio'}
                        </p>
                      </div>
                    </div>

                    <button className="px-3 py-1.5 rounded-xl bg-[#251e1a] text-[#f3c5a6] text-[11px] font-bold border border-[#f3c5a6]/30">
                      Load
                    </button>
                  </div>
                ))
              ) : (
                <div className="py-12 text-center text-xs text-[#8f867e]">
                  No completed offline downloads available yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Stream-Only Notice Modal */}
      {streamOnlyNotice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setStreamOnlyNotice(null)}
        >
          <div
            className="w-full max-w-md bg-[#141210] border border-white/[0.08] rounded-3xl p-6 shadow-2xl flex flex-col gap-4 text-[#fbf6f1]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
              <div className="flex items-center gap-2.5">
                <Info className="w-5 h-5 text-amber-400" />
                <h3 className="text-sm font-bold text-white">Stream-Only Track Notice</h3>
              </div>
              <button
                onClick={() => setStreamOnlyNotice(null)}
                className="p-1 rounded-lg text-[#8f867e] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-2.5 text-xs text-[#c4b9af] leading-relaxed">
              <p>
                <span className="font-bold text-white">"{streamOnlyNotice.title}"</span> by{' '}
                <span className="text-[#f3c5a6]">{streamOnlyNotice.artist}</span> is streamed
                directly from an online music provider.
              </p>
              <p>
                To protect licensing terms and ensure frame-accurate editing, external streams cannot
                be directly cut or exported.
              </p>
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-200/90 text-[11px]">
                Tip: Click <span className="font-bold text-white">Download</span> in AURA to save an
                authorized high-quality local copy to your device, then load it into MP3 Studio Cutter!
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setStreamOnlyNotice(null)}
                className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white text-xs font-bold transition-all"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
