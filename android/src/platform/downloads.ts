/**
 * AURA DownloadManager — Production Dual-Destination Downloads
 * =============================================================
 * Supports:
 *   1. "Download to PC": Native file dialog, saves to user-chosen path.
 *   2. "Download inside AURA": Stored in app data directory for 100% offline playback.
 *
 * Reliability & Fidelity:
 *   - Offline manifest in IndexedDB
 *   - Atomic file writes (.part -> target)
 *   - Provider validation & DRM protection checks (never writes HTML/JSON errors to disk)
 *   - Audio magic-byte verification (ID3/MP3, M4A/AAC, FLAC, WAV, OGG)
 *   - Real progress, transfer speed (bytes/sec), byte counts
 *   - Cancellation tokens (AbortController) with partial file cleanup
 *   - Bounded concurrency queue (max 3 active transfers)
 *   - External file deletion detection and restart recovery
 */

import { isTauri, isCapacitor } from './platform';
import {
  writeDownloadedFile,
  deleteLocalFile,
  saveFileToPC,
  saveFileToPhone,
  checkFileExists,
  sanitizeFilename,
  getAppDownloadsDirectory,
  openDownloadsFolder,
  revealInFinder,
  verifyAudioFile,
} from './filesystem';
import { get as idbGet, set as idbSet, del as idbDel, keys as idbKeys } from 'idb-keyval';
import { Track } from '../types/audio';
import { API_HOST, apiClient } from '../services/apiClient';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type DownloadDestination = 'aura' | 'pc' | 'phone';
export type DownloadStatus = 'pending' | 'downloading' | 'complete' | 'failed' | 'cancelled';

export interface DownloadRecord {
  id: string; // `${trackId}_${destination}`
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  album?: string;
  artwork: string;
  duration: number;
  codec?: string;
  qualityTier: string;
  destination: DownloadDestination;
  status: DownloadStatus;
  progress: number; // 0.0 – 1.0
  bytesTransferred?: number;
  totalBytes?: number;
  downloadSpeedBps?: number;
  localPath: string | null;
  fileSizeBytes: number;
  downloadedAt: number;
  error?: string;
  provider: string;
  track?: Track;
}

// ---------------------------------------------------------------------------
// Storage Keys & Constants
// ---------------------------------------------------------------------------

const IDB_PREFIX = 'aura_download_';
const DOWNLOAD_PREFS_KEY = 'aura_download_prefs_v1';
const toKey = (id: string) => `${IDB_PREFIX}${id}`;
const MAX_CONCURRENT_DOWNLOADS = 3;

export interface DownloadPreferences {
  wifiOnly: boolean;
  maxCacheMb: number; // 0 = Unlimited, otherwise cap in MiB for 'aura' offline vault
}

const DEFAULT_DOWNLOAD_PREFS: DownloadPreferences = {
  wifiOnly: false,
  maxCacheMb: 0,
};

export function loadDownloadPreferences(): DownloadPreferences {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(DOWNLOAD_PREFS_KEY) : null;
    if (!raw) return { ...DEFAULT_DOWNLOAD_PREFS };
    const parsed = JSON.parse(raw);
    return {
      wifiOnly: Boolean(parsed?.wifiOnly),
      maxCacheMb:
        typeof parsed?.maxCacheMb === 'number' && Number.isFinite(parsed.maxCacheMb) && parsed.maxCacheMb >= 0
          ? parsed.maxCacheMb
          : 0,
    };
  } catch {
    return { ...DEFAULT_DOWNLOAD_PREFS };
  }
}

export function saveDownloadPreferences(prefs: DownloadPreferences): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DOWNLOAD_PREFS_KEY, JSON.stringify(prefs));
    }
  } catch {}
}

export function checkDownloadNetworkAllowed(wifiOnly: boolean): { allowed: boolean; reason?: string } {
  if (!wifiOnly) return { allowed: true };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { allowed: false, reason: 'Offline: No network connection available' };
  }
  const conn = typeof navigator !== 'undefined' ? (navigator as any).connection : undefined;
  const connType = typeof conn?.type === 'string' ? conn.type.toLowerCase() : '';
  if (connType && connType !== 'wifi' && connType !== 'ethernet' && connType !== 'unknown') {
    return {
      allowed: false,
      reason: 'Paused: Wi-Fi Only Offline Mode is enabled',
    };
  }
  return { allowed: true };
}

// Active in-flight cancellations
const activeControllers = new Map<string, AbortController>();
let batchCancelRequested = false;

// Concurrency queue
interface QueuedJob {
  track: Track;
  destination: DownloadDestination;
  resolve: (rec: DownloadRecord) => void;
  reject: (err: any) => void;
}
const downloadQueue: QueuedJob[] = [];
let activeCount = 0;

// Listeners for live progress updates
type DownloadListener = (record: DownloadRecord) => void;
const listeners = new Set<DownloadListener>();

function notify(record: DownloadRecord) {
  listeners.forEach((fn) => {
    try {
      fn(record);
    } catch (e) {
      console.warn('Download listener error:', e);
    }
  });
}

// Dynamic convertFileSrc resolver
let convertFileSrcFn: ((path: string) => string) | null = null;
if (isTauri) {
  import('@tauri-apps/api/core')
    .then((m) => {
      convertFileSrcFn = m.convertFileSrc;
    })
    .catch(() => {});
}

// ---------------------------------------------------------------------------
// Provider & Audio Source Helpers
// ---------------------------------------------------------------------------

export function resolveProvider(track: Track): string {
  if (track.isLocal) return 'Local Music';
  if (track.id.startsWith('saavn_')) return 'Online Stream (320kbps AAC)';
  if (track.id.startsWith('itunes_')) return 'Online Preview (256kbps AAC)';
  if (track.id.startsWith('audius_')) return 'Online Stream';
  if ((track as any).sourceType) return (track as any).sourceType;
  return 'AURA Catalog';
}

/**
 * Validates whether the track is authorized for audio download.
 * Respects DRM and provider streaming-only restrictions.
 */
export function checkDownloadAuthorization(track: Track): { authorized: boolean; reason?: string } {
  if (!track || !track.id) {
    return { authorized: false, reason: 'Invalid track data' };
  }

  // Check for DRM or explicitly protected stream sources
  if ((track as any).isDrmProtected || (track as any).streamingOnly || (track as any).isEncryptedStream) {
    return {
      authorized: false,
      reason: 'This audio is DRM-protected and not authorized for offline downloading.',
    };
  }

  // Check for external proprietary subscription sources without download rights
  if ((track as any).provider === 'Spotify' && !track.audioUrl) {
    return {
      authorized: false,
      reason: 'External streaming sources do not permit direct audio file downloads.',
    };
  }

  return { authorized: true };
}

/**
 * Resolves the authenticated downloadable stream URL for a track.
 */
async function resolveAudioSourceUrl(track: Track): Promise<string> {
  // 1. Local file blob URL
  if (track.audioUrl && track.audioUrl.startsWith('blob:')) {
    return track.audioUrl;
  }

  // 2. Online JioSaavn stream
  if (track.id.startsWith('saavn_')) {
    return `${API_HOST}/api/v1/tracks/online/${track.id}/stream`;
  }

  // 3. iTunes or Audius online track
  if (track.id.startsWith('itunes_') || track.id.startsWith('audius_') || track.id.startsWith('online_')) {
    return `${API_HOST}/api/v1/tracks/online/${track.id}/stream`;
  }

  // 4. Stream URL explicitly attached
  if (track.streamUrl) {
    return track.streamUrl.startsWith('http') ? track.streamUrl : `${API_HOST}${track.streamUrl}`;
  }

  // 5. Existing direct HTTP URL (if not expired)
  if (track.audioUrl && (track.audioUrl.startsWith('http://') || track.audioUrl.startsWith('https://'))) {
    return track.audioUrl;
  }

  // 6. AURA Catalog Track — attempt stream token exchange for authorized signed access
  try {
    const tier = track.qualityTier || (track.isLossless ? 'HI_RES_LOSSLESS' : 'HIGH');
    const tokenRes = await apiClient.getStreamToken(track.id, tier as any);
    if (tokenRes?.streamUrl) {
      return tokenRes.streamUrl.startsWith('http')
        ? tokenRes.streamUrl
        : `${API_HOST}${tokenRes.streamUrl}`;
    }
  } catch (err) {
    console.warn('[DownloadManager] Signed token fetch failed, attempting direct stream endpoint:', err);
  }

  if (track.audioUrl && track.audioUrl.startsWith('/')) {
    return `${API_HOST}${track.audioUrl}`;
  }

  return `${API_HOST}/api/v1/tracks/${track.id}/stream`;
}

function detectExtension(contentType: string | null, track: Track): string {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('flac') || track.codec === 'FLAC') return 'flac';
  if (ct.includes('mp4') || ct.includes('m4a') || ct.includes('aac')) return 'm4a';
  if (ct.includes('opus') || ct.includes('ogg') || track.codec === 'OPUS') return 'opus';
  if (ct.includes('wav')) return 'wav';
  if (track.id.startsWith('saavn_')) return 'm4a'; // JioSaavn streams are AAC in M4A container
  return 'mp3';
}

/**
 * Validates audio file magic bytes to verify real audio content and reject HTML/JSON errors.
 */
function validateAudioMagicBytes(headerSlice: Uint8Array): { valid: boolean; format: string } {
  if (headerSlice.length < 4) {
    return { valid: false, format: 'truncated' };
  }

  // Check for HTML or JSON strings
  let text = '';
  for (let i = 0; i < Math.min(headerSlice.length, 32); i++) {
    text += String.fromCharCode(headerSlice[i]);
  }
  const lower = text.toLowerCase();
  if (
    lower.includes('<!doc') ||
    lower.includes('<html') ||
    lower.includes('<head') ||
    lower.startsWith('{"error') ||
    lower.startsWith('{"message') ||
    lower.startsWith('{"status')
  ) {
    return { valid: false, format: 'error_payload' };
  }

  // ID3v2 MP3 tag ('ID3')
  if (headerSlice[0] === 0x49 && headerSlice[1] === 0x44 && headerSlice[2] === 0x33) {
    return { valid: true, format: 'mp3' };
  }

  // MPEG Frame Sync (0xFF followed by 0xE0-0xFF)
  if (headerSlice[0] === 0xff && (headerSlice[1] & 0xe0) === 0xe0) {
    return { valid: true, format: 'mp3' };
  }

  // FLAC ('fLaC')
  if (
    headerSlice[0] === 0x66 &&
    headerSlice[1] === 0x4c &&
    headerSlice[2] === 0x61 &&
    headerSlice[3] === 0x43
  ) {
    return { valid: true, format: 'flac' };
  }

  // Ogg ('OggS')
  if (
    headerSlice[0] === 0x4f &&
    headerSlice[1] === 0x67 &&
    headerSlice[2] === 0x67 &&
    headerSlice[3] === 0x53
  ) {
    return { valid: true, format: 'ogg' };
  }

  // WAV ('RIFF' at 0..4)
  if (
    headerSlice.length >= 12 &&
    headerSlice[0] === 0x52 &&
    headerSlice[1] === 0x49 &&
    headerSlice[2] === 0x46 &&
    headerSlice[3] === 0x46
  ) {
    return { valid: true, format: 'wav' };
  }

  // MP4 / M4A ('ftyp' at 4..8)
  if (
    headerSlice.length >= 8 &&
    headerSlice[4] === 0x66 &&
    headerSlice[5] === 0x74 &&
    headerSlice[6] === 0x79 &&
    headerSlice[7] === 0x70
  ) {
    return { valid: true, format: 'm4a' };
  }

  // ADTS AAC
  if (headerSlice[0] === 0xff && (headerSlice[1] & 0xf6) === 0xf0) {
    return { valid: true, format: 'aac' };
  }

  // If header didn't match known signatures, allow if not an error document
  return { valid: true, format: 'generic_audio' };
}

// ---------------------------------------------------------------------------
// Internal Record Operations
// ---------------------------------------------------------------------------

async function loadRecord(id: string): Promise<DownloadRecord | null> {
  const result = await idbGet<DownloadRecord>(toKey(id));
  return result ?? null;
}

async function saveRecord(record: DownloadRecord): Promise<void> {
  await idbSet(toKey(record.id), record);
  notify(record);

  // Dual-write: Always sync complete downloads to Native SQLite dev.db
  if (record.status === 'complete' && record.destination === 'aura') {
    try {
      await apiClient.saveDownloadRecord({
        trackId: record.trackId,
        localPath: record.localPath,
        fileSizeBytes: record.fileSizeBytes,
        codec: record.codec || 'AAC',
        bitrate: (record.track as any)?.bitrate || 320,
        qualityTier: record.qualityTier || 'HIGH',
        track: record.track,
      });
    } catch (e) {
      console.warn('[DownloadManager] Failed syncing download to native SQLite:', e);
    }
  }
}

async function deleteRecord(id: string): Promise<void> {
  await idbDel(toKey(id));
  const trackId = id.replace(/_(aura|pc|phone)$/, '');
  try {
    await apiClient.deleteDownloadRecord(trackId);
  } catch (e) {
    console.warn('[DownloadManager] Failed deleting download from native SQLite:', e);
  }
}

// ---------------------------------------------------------------------------
// Core Download Execution
// ---------------------------------------------------------------------------

async function _executeDownloadInternal(
  track: Track,
  destination: DownloadDestination
): Promise<DownloadRecord> {
  const jobKey = `${track.id}_${destination}`;

  // 1. Check download authorization
  const authCheck = checkDownloadAuthorization(track);
  if (!authCheck.authorized) {
    throw new Error(authCheck.reason || 'Track is not authorized for download');
  }

  // 2. Check if existing completed download exists and file still exists on disk
  const existing = await loadRecord(jobKey);
  if (existing && existing.status === 'complete' && existing.localPath) {
    const exists = await checkFileExists(existing.localPath);
    if (exists) {
      return existing;
    }
  }

  // 3. Prevent duplicate concurrent downloads for same track and destination
  if (activeControllers.has(jobKey)) {
    throw new Error('A download for this track and destination is already in progress');
  }

  const controller = new AbortController();
  activeControllers.set(jobKey, controller);

  const initialRecord: DownloadRecord = {
    id: jobKey,
    trackId: track.id,
    trackTitle: track.title,
    trackArtist: track.artist,
    album: track.album,
    artwork: track.artworkUrl || track.artwork || '',
    duration: track.duration,
    codec: track.codec || (track.id.startsWith('saavn_') ? 'AAC (320kbps)' : 'MP3'),
    qualityTier: track.qualityTier || (track.isLossless ? 'HI_RES_LOSSLESS' : 'HIGH'),
    destination,
    status: 'downloading',
    progress: 0.05,
    bytesTransferred: 0,
    totalBytes: track.fileSize || 0,
    downloadSpeedBps: 0,
    localPath: null,
    fileSizeBytes: 0,
    downloadedAt: Date.now(),
    provider: resolveProvider(track),
    track,
  };

  await saveRecord(initialRecord);
  let currentRecord = initialRecord;

  try {
    let audioBytes: Uint8Array;
    let detectedExt = 'mp3';

    if (track.fileBlob) {
      // Local file blob: read bytes directly
      audioBytes = new Uint8Array(await track.fileBlob.arrayBuffer());
      detectedExt = detectExtension(track.fileBlob.type, track);
      currentRecord.progress = 0.8;
      currentRecord.fileSizeBytes = audioBytes.byteLength;
      currentRecord.bytesTransferred = audioBytes.byteLength;
      currentRecord.totalBytes = audioBytes.byteLength;
      await saveRecord(currentRecord);
    } else {
      // Online / catalog stream: resolve authorized URL
      const targetUrl = await resolveAudioSourceUrl(track);
      const response = await fetch(targetUrl, {
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(
          `Media server returned HTTP ${response.status} (${response.statusText || 'Error'})`
        );
      }

      const contentType = response.headers.get('content-type') || '';
      if (
        contentType.includes('text/html') ||
        contentType.includes('application/json') ||
        contentType.includes('text/plain')
      ) {
        throw new Error('Provider returned non-audio response (unauthorized or rate limited)');
      }

      detectedExt = detectExtension(contentType, track);
      const contentLength = Number(response.headers.get('content-length') || 0);
      const reader = response.body?.getReader();

      if (!reader) {
        throw new Error('Readable stream not available on media response');
      }

      const chunks: Uint8Array[] = [];
      let receivedBytes = 0;
      let lastProgressUpdate = Date.now();
      let lastBytesSample = 0;
      let currentSpeed = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        chunks.push(value);
        receivedBytes += value.byteLength;

        // Calculate speed & throttle UI progress updates
        const now = Date.now();
        const timeDiff = now - lastProgressUpdate;
        if (timeDiff > 150) {
          const bytesDiff = receivedBytes - lastBytesSample;
          currentSpeed = Math.round((bytesDiff / timeDiff) * 1000);
          lastBytesSample = receivedBytes;
          lastProgressUpdate = now;

          const progress = contentLength > 0 ? Math.min(0.95, receivedBytes / contentLength) : 0.5;
          currentRecord = {
            ...currentRecord,
            progress,
            bytesTransferred: receivedBytes,
            totalBytes: contentLength > 0 ? contentLength : receivedBytes,
            downloadSpeedBps: currentSpeed,
            fileSizeBytes: receivedBytes,
          };
          notify(currentRecord);
        }
      }

      // Assemble full binary buffer
      audioBytes = new Uint8Array(receivedBytes);
      let offset = 0;
      for (const chunk of chunks) {
        audioBytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
    }

    if (controller.signal.aborted) {
      throw new Error('Download cancelled by user');
    }

    // Minimum size check (must be at least 10KB to be real audio)
    if (audioBytes.byteLength < 10000) {
      throw new Error(
        `Downloaded file size (${audioBytes.byteLength} bytes) is too small to be playable audio`
      );
    }

    // Verify audio magic bytes
    const magic = validateAudioMagicBytes(audioBytes.subarray(0, 32));
    if (!magic.valid) {
      throw new Error('Downloaded stream failed audio header verification (invalid media format)');
    }

    let finalLocalPath: string;

    if (destination === 'pc') {
      const defaultFilename = `${track.artist} - ${track.title}`;
      const savedPath = await saveFileToPC(defaultFilename, audioBytes, detectedExt);

      if (!savedPath) {
        // User cancelled file save dialog
        currentRecord = { ...currentRecord, status: 'cancelled', progress: 0 };
        await deleteRecord(jobKey);
        notify(currentRecord);
        return currentRecord;
      }
      finalLocalPath = savedPath;
    } else if (destination === 'phone') {
      const defaultFilename = `${track.artist} - ${track.title}`;
      finalLocalPath = await saveFileToPhone(defaultFilename, audioBytes, detectedExt, {
        title: track.title,
        artist: track.artist,
        album: track.album || 'Single',
      });
    } else {
      // Inside AURA (Available Offline)
      const sanitizedId = track.id.replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `${sanitizedId}.${detectedExt}`;

      if (isTauri || isCapacitor) {
        finalLocalPath = await writeDownloadedFile({
          filename,
          data: audioBytes,
          directory: 'downloads',
        });
      } else {
        const mime = `audio/${detectedExt === 'm4a' ? 'mp4' : detectedExt}`;
        const blob = new Blob([audioBytes], { type: mime });
        await idbSet(`aura_offline_blob_${track.id}`, blob);
        finalLocalPath = `idb:${track.id}`;
      }
    }

    currentRecord = {
      ...currentRecord,
      status: 'complete',
      progress: 1,
      bytesTransferred: audioBytes.byteLength,
      totalBytes: audioBytes.byteLength,
      downloadSpeedBps: 0,
      localPath: finalLocalPath,
      fileSizeBytes: audioBytes.byteLength,
      downloadedAt: Date.now(),
      error: undefined,
    };

    await saveRecord(currentRecord);
    return currentRecord;
  } catch (err: any) {
    if (controller.signal.aborted || err?.name === 'AbortError') {
      currentRecord = { ...currentRecord, status: 'cancelled', progress: 0, error: 'Cancelled' };
    } else {
      currentRecord = {
        ...currentRecord,
        status: 'failed',
        progress: 0,
        error: err?.message || 'Download failed',
      };
    }
    await saveRecord(currentRecord);
    throw err;
  } finally {
    activeControllers.delete(jobKey);
  }
}

// ---------------------------------------------------------------------------
// Concurrency Controller
// ---------------------------------------------------------------------------

function processNextInQueue() {
  if (activeCount >= MAX_CONCURRENT_DOWNLOADS || downloadQueue.length === 0) {
    return;
  }

  const nextJob = downloadQueue.shift();
  if (!nextJob) return;

  activeCount++;
  _executeDownloadInternal(nextJob.track, nextJob.destination)
    .then((record) => nextJob.resolve(record))
    .catch((err) => nextJob.reject(err))
    .finally(() => {
      activeCount--;
      processNextInQueue();
    });
}

function queueDownload(track: Track, destination: DownloadDestination): Promise<DownloadRecord> {
  return new Promise<DownloadRecord>((resolve, reject) => {
    downloadQueue.push({ track, destination, resolve, reject });
    processNextInQueue();
  });
}

// ---------------------------------------------------------------------------
// DownloadManager Public API
// ---------------------------------------------------------------------------

export const DownloadManager = {
  getPreferences(): DownloadPreferences {
    return loadDownloadPreferences();
  },

  setPreferences(updates: Partial<DownloadPreferences>): DownloadPreferences {
    const current = loadDownloadPreferences();
    const next: DownloadPreferences = {
      wifiOnly: typeof updates.wifiOnly === 'boolean' ? updates.wifiOnly : current.wifiOnly,
      maxCacheMb:
        typeof updates.maxCacheMb === 'number' && Number.isFinite(updates.maxCacheMb) && updates.maxCacheMb >= 0
          ? updates.maxCacheMb
          : current.maxCacheMb,
    };
    saveDownloadPreferences(next);
    return next;
  },

  subscribe(fn: DownloadListener): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  /**
   * Initializes DownloadManager and handles restart recovery.
   * If any downloads were interrupted mid-flight, marks them as failed.
   */
  async init(): Promise<void> {
    try {
      const records = await this.getAllDownloads();
      for (const r of records) {
        if (r.status === 'downloading' || r.status === 'pending') {
          await saveRecord({
            ...r,
            status: 'failed',
            progress: 0,
            error: 'Download interrupted by application shutdown',
          });
        }
      }
    } catch (err) {
      console.warn('[DownloadManager] Init error:', err);
    }
  },

  async downloadToPC(track: Track): Promise<DownloadRecord> {
    return queueDownload(track, 'pc');
  },

  async downloadToPhone(track: Track): Promise<DownloadRecord> {
    return queueDownload(track, 'phone');
  },

  async downloadToAura(track: Track): Promise<DownloadRecord> {
    return queueDownload(track, 'aura');
  },

  async cancelDownload(trackId: string, destination?: DownloadDestination): Promise<void> {
    const keysToCancel = destination
      ? [`${trackId}_${destination}`]
      : [`${trackId}_aura`, `${trackId}_pc`, `${trackId}_phone`];

    // Remove from queue if pending
    for (let i = downloadQueue.length - 1; i >= 0; i--) {
      const job = downloadQueue[i];
      if (job.track.id === trackId && (!destination || job.destination === destination)) {
        job.reject(new Error('Download cancelled by user'));
        downloadQueue.splice(i, 1);
      }
    }

    for (const key of keysToCancel) {
      const controller = activeControllers.get(key);
      if (controller) {
        controller.abort();
        activeControllers.delete(key);
      }
      const record = await loadRecord(key);
      if (record && (record.status === 'downloading' || record.status === 'pending')) {
        await saveRecord({ ...record, status: 'cancelled', progress: 0, error: 'Cancelled' });
      }
    }
  },

  async retryDownload(
    trackId: string,
    destination: DownloadDestination = 'aura'
  ): Promise<DownloadRecord> {
    const jobKey = `${trackId}_${destination}`;
    const record = await loadRecord(jobKey);
    if (!record || !record.track) {
      throw new Error('Track metadata not available for retry');
    }
    return queueDownload(record.track, destination);
  },

  async deleteDownload(trackId: string, destination: DownloadDestination = 'aura'): Promise<void> {
    const jobKey = `${trackId}_${destination}`;
    const record = await loadRecord(jobKey);
    if (!record) return;

    if (record.localPath) {
      if (record.localPath.startsWith('idb:')) {
        await idbDel(`aura_offline_blob_${trackId}`);
      } else {
        await deleteLocalFile(record.localPath).catch(() => {});
      }
    }

    await deleteRecord(jobKey);
    notify({ ...record, status: 'cancelled', progress: 0 });
  },

  async getAllDownloads(): Promise<DownloadRecord[]> {
    let idbRecords: DownloadRecord[] = [];
    try {
      const allKeys = (await idbKeys()) as string[];
      const downloadKeys = allKeys.filter((k) => String(k).startsWith(IDB_PREFIX));
      const records = await Promise.all(downloadKeys.map((k) => idbGet<DownloadRecord>(k)));
      idbRecords = (records.filter(Boolean) as DownloadRecord[]);
    } catch {}

    // Hydrate from Native SQLite dev.db (immune to WebView cache clears and APK updates)
    try {
      const nativeDownloads = await apiClient.getDownloads();
      if (Array.isArray(nativeDownloads) && nativeDownloads.length > 0) {
        const idbMap = new Map<string, DownloadRecord>();
        for (const r of idbRecords) idbMap.set(r.trackId, r);

        for (const nd of nativeDownloads) {
          if (!idbMap.has(nd.trackId)) {
            const reconstructed: DownloadRecord = {
              id: `${nd.trackId}_aura`,
              trackId: nd.trackId,
              trackTitle: nd.trackTitle || nd.track?.title || 'Downloaded Track',
              trackArtist: nd.trackArtist || nd.track?.artist || 'Unknown Artist',
              album: nd.track?.album || '',
              artwork: nd.artwork || nd.track?.artwork || '',
              duration: nd.duration || nd.track?.duration || 0,
              codec: nd.codec || 'AAC',
              qualityTier: nd.qualityTier || 'HIGH',
              destination: 'aura',
              status: 'complete',
              progress: 1.0,
              localPath: nd.localPath,
              fileSizeBytes: nd.fileSizeBytes || 0,
              downloadedAt: nd.downloadedAt || Date.now(),
              provider: nd.trackId.startsWith('saavn_') ? 'jiosaavn' : nd.trackId.startsWith('itunes_') ? 'itunes' : 'local',
              track: nd.track,
            };
            idbRecords.push(reconstructed);
            // Re-seed IDB
            idbSet(toKey(reconstructed.id), reconstructed).catch(() => {});
          }
        }
      }
    } catch (sqliteErr) {
      console.warn('[DownloadManager] Failed reading downloads from native SQLite:', sqliteErr);
    }

    return idbRecords.sort(
      (a, b) => b.downloadedAt - a.downloadedAt
    );
  },

  async getOfflineAuraTracks(): Promise<DownloadRecord[]> {
    const all = await this.getAllDownloads();
    return all.filter((r) => r.destination === 'aura' && r.status === 'complete');
  },

  async getPcDownloads(): Promise<DownloadRecord[]> {
    const all = await this.getAllDownloads();
    return all.filter((r) => r.destination === 'pc' && r.status === 'complete');
  },

  async getPhoneDownloads(): Promise<DownloadRecord[]> {
    const all = await this.getAllDownloads();
    return all.filter((r) => r.destination === 'phone' && r.status === 'complete');
  },

  async isTrackDownloaded(
    trackId: string,
    destination: DownloadDestination = 'aura'
  ): Promise<boolean> {
    const record = await loadRecord(`${trackId}_${destination}`);
    if (!record || record.status !== 'complete' || !record.localPath) return false;
    return checkFileExists(record.localPath);
  },

  async isOfflineListeningReady(trackId: string): Promise<boolean> {
    return this.isTrackDownloaded(trackId, 'aura');
  },

  async getDownloadedLocalPath(trackId: string): Promise<string | null> {
    const record = await loadRecord(`${trackId}_aura`);
    if (!record || record.status !== 'complete' || !record.localPath) return null;
    const exists = await checkFileExists(record.localPath);
    return exists ? record.localPath : null;
  },

  async getDownloadRecord(
    trackId: string,
    destination: DownloadDestination = 'aura'
  ): Promise<DownloadRecord | null> {
    return loadRecord(`${trackId}_${destination}`);
  },

  /**
   * Resolves local playable media URL for offline playback.
   * If local file was deleted externally, updates manifest to 'failed' and returns null.
   */
  async getLocalPlaybackUrl(trackId: string): Promise<string | null> {
    const record = await loadRecord(`${trackId}_aura`);
    if (!record || record.status !== 'complete' || !record.localPath) {
      return null;
    }

    // Web IndexedDB storage
    if (record.localPath.startsWith('idb:')) {
      const blob = await idbGet<Blob>(`aura_offline_blob_${trackId}`);
      if (!blob) {
        await saveRecord({ ...record, status: 'failed', error: 'Offline audio blob missing' });
        return null;
      }
      return URL.createObjectURL(blob);
    }

    // Native filesystem verification
    const exists = await checkFileExists(record.localPath);
    if (!exists) {
      console.warn(`[DownloadManager] Downloaded file missing at path: ${record.localPath}`);
      await saveRecord({ ...record, status: 'failed', error: 'Local file deleted or missing' });
      return null;
    }

    if (isTauri) {
      if (convertFileSrcFn) {
        return convertFileSrcFn(record.localPath);
      }
      try {
        const { convertFileSrc } = await import('@tauri-apps/api/core');
        convertFileSrcFn = convertFileSrc;
        return convertFileSrc(record.localPath);
      } catch {
        return record.localPath;
      }
    }

    return record.localPath;
  },

  async openDownloadsFolder(): Promise<void> {
    return openDownloadsFolder();
  },

  async revealFile(path: string): Promise<void> {
    return revealInFinder(path);
  },

  /**
   * Cancels any running or queued batch download cleanly.
   */
  async cancelBatchDownload(): Promise<void> {
    batchCancelRequested = true;
    for (let i = downloadQueue.length - 1; i >= 0; i--) {
      const job = downloadQueue[i];
      job.reject(new Error('Batch download cancelled by user'));
      downloadQueue.splice(i, 1);
    }
    for (const [key, controller] of Array.from(activeControllers.entries())) {
      controller.abort();
      activeControllers.delete(key);
      const record = await loadRecord(key);
      if (record && (record.status === 'downloading' || record.status === 'pending')) {
        await saveRecord({ ...record, status: 'cancelled', progress: 0, error: 'Cancelled' });
      }
    }
  },

  /**
   * Trims oldest 'aura' offline files when storage exceeds maxCacheMb (> 0).
   */
  async enforceCacheLimit(maxCacheMb: number, protectedTrackIds?: Set<string>): Promise<{ evictedCount: number; bytesFreed: number }> {
    if (!Number.isFinite(maxCacheMb) || maxCacheMb <= 0) {
      return { evictedCount: 0, bytesFreed: 0 };
    }
    const maxBytes = maxCacheMb * 1024 * 1024;
    const records = await this.getOfflineAuraTracks();
    // Oldest first for LRU/FIFO cache eviction
    const oldestFirst = [...records].sort((a, b) => (a.downloadedAt || 0) - (b.downloadedAt || 0));
    let totalBytes = oldestFirst.reduce((sum, r) => sum + (r.fileSizeBytes || 0), 0);
    let evictedCount = 0;
    let bytesFreed = 0;

    for (const rec of oldestFirst) {
      if (totalBytes <= maxBytes) break;
      if (protectedTrackIds?.has(rec.trackId)) continue;
      const size = rec.fileSizeBytes || 0;
      await this.deleteDownload(rec.trackId, 'aura');
      totalBytes -= size;
      bytesFreed += size;
      evictedCount++;
    }
    return { evictedCount, bytesFreed };
  },

  /**
   * Batch downloads a list of tracks (e.g. from an album, playlist, or Liked Songs) into AURA offline storage.
   */
  async downloadBatch(
    tracks: Track[],
    destination: DownloadDestination = 'aura',
    onProgress?: (completed: number, total: number) => void
  ): Promise<DownloadRecord[]> {
    const prefs = loadDownloadPreferences();
    const netCheck = checkDownloadNetworkAllowed(destination === 'aura' && prefs.wifiOnly);
    if (!netCheck.allowed) {
      throw new Error(netCheck.reason || 'Paused: Wi-Fi Only Offline Mode is enabled');
    }

    batchCancelRequested = false;
    const results: DownloadRecord[] = [];
    const protectedIds = new Set(tracks.map((t) => t.id));
    let completedCount = 0;

    for (const track of tracks) {
      if (batchCancelRequested) {
        break;
      }
      const perTrackNetCheck = checkDownloadNetworkAllowed(destination === 'aura' && prefs.wifiOnly);
      if (!perTrackNetCheck.allowed) {
        throw new Error(perTrackNetCheck.reason || 'Paused: Wi-Fi Only Offline Mode is enabled');
      }

      try {
        const isAlreadyDownloaded = await this.isTrackDownloaded(track.id, destination);
        if (isAlreadyDownloaded) {
          const rec = await this.getDownloadRecord(track.id, destination);
          if (rec) results.push(rec);
        } else {
          const dl = destination === 'pc' ? await this.downloadToPC(track) : await this.downloadToAura(track);
          results.push(dl);
        }
      } catch (err) {
        if (batchCancelRequested) break;
        console.warn(`[DownloadManager] Batch download failed for track ${track.title}:`, err);
      } finally {
        completedCount++;
        onProgress?.(completedCount, tracks.length);
      }
    }

    if (destination === 'aura' && prefs.maxCacheMb > 0) {
      await this.enforceCacheLimit(prefs.maxCacheMb, protectedIds);
    }
    return results;
  },

  /**
   * Calculates total offline storage telemetry used by AURA downloads.
   */
  async getStorageUsage(): Promise<{ bytesUsed: number; trackCount: number; formattedSize: string }> {
    const records = await this.getAllDownloads();
    const complete = records.filter((r) => r.status === 'complete');
    const bytesUsed = complete.reduce((sum, r) => sum + (r.fileSizeBytes || 0), 0);
    const trackCount = complete.length;

    let formattedSize = '0 MB';
    if (bytesUsed >= 1024 * 1024 * 1024) {
      formattedSize = `${(bytesUsed / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    } else {
      formattedSize = `${(bytesUsed / (1024 * 1024)).toFixed(1)} MB`;
    }

    return { bytesUsed, trackCount, formattedSize };
  },

  /**
   * Clears all offline audio downloads, deleting physical files and metadata.
   */
  async clearAllDownloads(destination?: DownloadDestination): Promise<{ count: number; bytesFreed: number }> {
    const records = await this.getAllDownloads();
    const toDelete = destination ? records.filter((r) => r.destination === destination) : records;
    let count = 0;
    let bytesFreed = 0;

    for (const rec of toDelete) {
      bytesFreed += rec.fileSizeBytes || 0;
      await this.deleteDownload(rec.trackId, rec.destination);
      count++;
    }

    return { count, bytesFreed };
  },
};
