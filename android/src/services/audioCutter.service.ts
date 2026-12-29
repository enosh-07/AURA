/**
 * AURA Audio Cutter Service
 * ==========================
 * Dual-Mode Precision MP3 Segment Extraction Engine:
 *   1. Stream Copy (Lossless & Bit-Perfect):
 *      Scans MPEG Layer III audio frames and extracts exact frame sequences
 *      without lossy re-encoding quality degradation. Preserves ID3 tags.
 *   2. Precision Re-Encode (Sample-Accurate):
 *      Decodes audio to PCM Float32 via Web Audio API, slices at exact sample
 *      boundaries (sub-millisecond accuracy), and encodes to genuine MP3
 *      via LAME MP3 Encoder at user-selected bitrate (up to 320kbps).
 */

import { Mp3Encoder } from '@breezystack/lamejs';

export interface AudioMetadata {
  duration: number; // in seconds
  sampleRate: number;
  channels: number;
  format: string;
  sizeBytes: number;
  bitrateKbps?: number;
}

export interface TrimOptions {
  startSec: number;
  endSec: number;
  mode?: 'auto' | 'stream_copy' | 're_encode';
  bitrateKbps?: number; // 128, 192, 256, 320 (default 320)
  onProgress?: (progress: number) => void; // 0.0 to 1.0
}

export interface TrimResult {
  data: Uint8Array;
  modeUsed: 'stream_copy' | 're_encode';
  modeDescription: string;
  duration: number;
  actualStartSec: number;
  actualEndSec: number;
  fileSizeBytes: number;
}

export interface DecodedAudio {
  audioBuffer: AudioBuffer;
  arrayBuffer: ArrayBuffer;
  metadata: AudioMetadata;
}

// ---------------------------------------------------------------------------
// MPEG Frame Constants & Lookup Tables
// ---------------------------------------------------------------------------

const MPEG1_LAYER3_BITRATES = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0,
];

const MPEG1_SAMPLERATES = [44100, 48000, 32000, 0];

const MPEG2_LAYER3_BITRATES = [
  0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0,
];

const MPEG2_SAMPLERATES = [22050, 24000, 16000, 0];
const MPEG25_SAMPLERATES = [11025, 12000, 8000, 0];

interface ParsedMpegFrame {
  offset: number;
  frameLength: number;
  samplesPerFrame: number;
  sampleRate: number;
  bitrateKbps: number;
  timestamp: number;
}

// ---------------------------------------------------------------------------
// Audio File Decoding & Waveform Peak Extraction
// ---------------------------------------------------------------------------

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!sharedAudioContext) {
    const AudioContextClass =
      window.AudioContext || (window as any).webkitAudioContext;
    sharedAudioContext = new AudioContextClass();
  }
  if (sharedAudioContext.state === 'suspended') {
    sharedAudioContext.resume().catch(() => {});
  }
  return sharedAudioContext;
}

export async function decodeAudioBytes(
  bytes: Uint8Array,
  filename = 'audio.mp3'
): Promise<DecodedAudio> {
  if (!bytes || bytes.byteLength < 64) {
    throw new Error('The audio file is empty or too small (<64 bytes) to be valid audio.');
  }

  // Detect HTML or JSON error payloads
  const checkLen = Math.min(64, bytes.byteLength);
  let asciiHeader = '';
  for (let i = 0; i < checkLen; i++) {
    asciiHeader += String.fromCharCode(bytes[i]);
  }
  asciiHeader = asciiHeader.toLowerCase();

  if (
    asciiHeader.includes('<!doctype') ||
    asciiHeader.includes('<html') ||
    asciiHeader.includes('<head') ||
    asciiHeader.startsWith('{"error') ||
    asciiHeader.startsWith('{"message') ||
    asciiHeader.startsWith('{"status')
  ) {
    throw new Error('The selected file contains an HTML or JSON error document instead of playable audio.');
  }

  const ctx = getAudioContext();
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {}
  }

  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );

  let audioBuffer: AudioBuffer | null = null;
  let decodeError: any = null;

  // Stage 1: Standard Web Audio API decodeAudioData
  try {
    const bufferCopy = arrayBuffer.slice(0);
    audioBuffer = await new Promise<AudioBuffer>((resolve, reject) => {
      // Support both promise and callback styles across browsers/webviews
      let settled = false;
      const res = ctx.decodeAudioData(
        bufferCopy,
        (buf) => {
          if (!settled) {
            settled = true;
            resolve(buf);
          }
        },
        (err) => {
          if (!settled) {
            settled = true;
            reject(err || new Error('Unable to decode audio data'));
          }
        }
      );
      if (res && typeof res.then === 'function') {
        res.then((buf) => {
          if (!settled) {
            settled = true;
            resolve(buf);
          }
        }).catch((err) => {
          if (!settled) {
            settled = true;
            reject(err);
          }
        });
      }
    });
  } catch (err) {
    decodeError = err;
  }

  // Stage 2: FLAC WebAssembly Decoder Fallback
  if (!audioBuffer && (bytes.length >= 4 && String.fromCharCode(...bytes.subarray(0, 4)) === 'fLaC' || filename.toLowerCase().endsWith('.flac'))) {
    try {
      const { pcmDecoderService } = await import('./pcmDecoder.service');
      const flacPcm = await pcmDecoderService.decodeFlac(bytes);
      audioBuffer = ctx.createBuffer(
        flacPcm.numberOfChannels,
        flacPcm.channelData[0].length,
        flacPcm.sampleRate
      );
      for (let c = 0; c < flacPcm.numberOfChannels; c++) {
        audioBuffer.copyToChannel(flacPcm.channelData[c], c);
      }
    } catch (flacErr) {
      console.warn('[AudioCutter] Wasm FLAC decoder fallback failed:', flacErr);
    }
  }

  // Stage 3: Opus/Ogg WebAssembly Decoder Fallback
  if (!audioBuffer && (bytes.length >= 4 && String.fromCharCode(...bytes.subarray(0, 4)) === 'OggS' || filename.toLowerCase().endsWith('.opus') || filename.toLowerCase().endsWith('.ogg'))) {
    try {
      const { pcmDecoderService } = await import('./pcmDecoder.service');
      const opusPcm = await pcmDecoderService.decodeOpus(bytes);
      audioBuffer = ctx.createBuffer(
        opusPcm.numberOfChannels,
        opusPcm.channelData[0].length,
        opusPcm.sampleRate
      );
      for (let c = 0; c < opusPcm.numberOfChannels; c++) {
        audioBuffer.copyToChannel(opusPcm.channelData[c], c);
      }
    } catch (opusErr) {
      console.warn('[AudioCutter] Wasm Opus decoder fallback failed:', opusErr);
    }
  }

  // Stage 4: Strip leading corrupted ID3v2 or non-audio junk and retry MP3 decode
  if (!audioBuffer) {
    let syncOffset = -1;
    const scanLimit = Math.min(bytes.length - 4, 1024 * 512);
    for (let i = 0; i < scanLimit; i++) {
      if (bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0) {
        syncOffset = i;
        break;
      }
    }

    if (syncOffset > 0) {
      try {
        const stripped = bytes.subarray(syncOffset);
        const strippedBuf = stripped.buffer.slice(
          stripped.byteOffset,
          stripped.byteOffset + stripped.byteLength
        );
        audioBuffer = await new Promise<AudioBuffer>((resolve, reject) => {
          ctx.decodeAudioData(strippedBuf, resolve, reject);
        });
      } catch (stripErr) {
        console.warn('[AudioCutter] Stripped MP3 decode retry failed:', stripErr);
      }
    }
  }

  if (!audioBuffer) {
    throw new Error(
      `Unable to decode audio data: ${decodeError?.message || 'File is corrupted, unsupported, or contains invalid audio samples'}`
    );
  }

  const ext = filename.split('.').pop()?.toLowerCase() || 'mp3';
  const metadata: AudioMetadata = {
    duration: audioBuffer.duration,
    sampleRate: audioBuffer.sampleRate,
    channels: audioBuffer.numberOfChannels,
    format: ext.toUpperCase(),
    sizeBytes: bytes.byteLength,
    bitrateKbps: Math.round(
      (bytes.byteLength * 8) / (audioBuffer.duration * 1000)
    ),
  };

  return { audioBuffer, arrayBuffer, metadata };
}

/**
 * Extracts normalized (0.0 to 1.0) waveform peaks from an AudioBuffer for visual rendering.
 */
export function extractWaveformPeaks(
  audioBuffer: AudioBuffer,
  targetBars = 180
): number[] {
  const channelData = audioBuffer.getChannelData(0);
  const totalSamples = channelData.length;
  const blockSize = Math.max(1, Math.floor(totalSamples / targetBars));
  const peaks: number[] = [];

  for (let i = 0; i < targetBars; i++) {
    const start = i * blockSize;
    const end = Math.min(start + blockSize, totalSamples);
    let max = 0;
    for (let j = start; j < end; j += 4) {
      const val = Math.abs(channelData[j]);
      if (val > max) max = val;
    }
    peaks.push(max);
  }

  // Normalize peaks so highest is 1.0
  const maxPeak = Math.max(...peaks, 0.01);
  return peaks.map((p) => Math.min(1.0, Math.max(0.04, p / maxPeak)));
}

// ---------------------------------------------------------------------------
// Lossless MP3 Stream Copy Extraction
// ---------------------------------------------------------------------------

/**
 * Parses ID3v2 header length if present.
 */
function parseId3v2Length(bytes: Uint8Array): number {
  if (
    bytes.length >= 10 &&
    bytes[0] === 0x49 &&
    bytes[1] === 0x44 &&
    bytes[2] === 0x33
  ) {
    // Synchsafe 4 bytes
    const s0 = bytes[6] & 0x7f;
    const s1 = bytes[7] & 0x7f;
    const s2 = bytes[8] & 0x7f;
    const s3 = bytes[9] & 0x7f;
    const tagSize = (s0 << 21) | (s1 << 14) | (s2 << 7) | s3;
    return 10 + tagSize;
  }
  return 0;
}

/**
 * Parses MPEG audio frames from an MP3 byte buffer.
 */
function parseMpegFrames(bytes: Uint8Array): {
  id3Header: Uint8Array;
  frames: ParsedMpegFrame[];
} {
  const id3Len = parseId3v2Length(bytes);
  const id3Header = id3Len > 0 ? bytes.subarray(0, id3Len) : new Uint8Array(0);

  const frames: ParsedMpegFrame[] = [];
  let offset = id3Len;
  let currentTimestamp = 0;

  while (offset + 4 <= bytes.length) {
    // Check frame sync: 11 bits set (0xFF followed by 0xE0-0xFF)
    if (bytes[offset] === 0xff && (bytes[offset + 1] & 0xe0) === 0xe0) {
      const b1 = bytes[offset + 1];
      const b2 = bytes[offset + 2];

      const versionId = (b1 >> 3) & 0x03; // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5
      const layerId = (b1 >> 1) & 0x03; // 1 = Layer III
      const bitrateIdx = (b2 >> 4) & 0x0f;
      const sampleRateIdx = (b2 >> 2) & 0x03;
      const padding = (b2 >> 1) & 0x01;

      // Only handle Layer III
      if (layerId === 1 && bitrateIdx > 0 && bitrateIdx < 15 && sampleRateIdx < 3) {
        let sampleRate = 44100;
        let bitrateKbps = 128;
        let samplesPerFrame = 1152;

        if (versionId === 3) {
          // MPEG-1
          sampleRate = MPEG1_SAMPLERATES[sampleRateIdx];
          bitrateKbps = MPEG1_LAYER3_BITRATES[bitrateIdx];
          samplesPerFrame = 1152;
        } else if (versionId === 2) {
          // MPEG-2
          sampleRate = MPEG2_SAMPLERATES[sampleRateIdx];
          bitrateKbps = MPEG2_LAYER3_BITRATES[bitrateIdx];
          samplesPerFrame = 576;
        } else if (versionId === 0) {
          // MPEG-2.5
          sampleRate = MPEG25_SAMPLERATES[sampleRateIdx];
          bitrateKbps = MPEG2_LAYER3_BITRATES[bitrateIdx];
          samplesPerFrame = 576;
        }

        const frameLength =
          versionId === 3
            ? Math.floor((144 * bitrateKbps * 1000) / sampleRate) + padding
            : Math.floor((72 * bitrateKbps * 1000) / sampleRate) + padding;

        if (frameLength > 0 && offset + frameLength <= bytes.length) {
          frames.push({
            offset,
            frameLength,
            samplesPerFrame,
            sampleRate,
            bitrateKbps,
            timestamp: currentTimestamp,
          });

          currentTimestamp += samplesPerFrame / sampleRate;
          offset += frameLength;
          continue;
        }
      }
    }
    offset++;
  }

  return { id3Header, frames };
}

/**
 * Performs bit-perfect stream copy cutting on raw MP3 bytes.
 */
export function cutMp3StreamCopy(
  mp3Bytes: Uint8Array,
  startSec: number,
  endSec: number
): TrimResult {
  const { id3Header, frames } = parseMpegFrames(mp3Bytes);

  if (frames.length < 5) {
    throw new Error('Not enough valid MP3 audio frames found for stream copy');
  }

  // Find frames that intersect with the [startSec, endSec] time range
  const selectedFrames = frames.filter((f) => {
    const frameEnd = f.timestamp + f.samplesPerFrame / f.sampleRate;
    return frameEnd > startSec && f.timestamp < endSec;
  });

  if (selectedFrames.length === 0) {
    throw new Error('No audio frames match the specified cut range');
  }

  const actualStart = selectedFrames[0].timestamp;
  const lastFrame = selectedFrames[selectedFrames.length - 1];
  const actualEnd = lastFrame.timestamp + lastFrame.samplesPerFrame / lastFrame.sampleRate;
  const cutDuration = Math.max(0, actualEnd - actualStart);

  // Compute total byte size: id3 header + all selected frame slices
  const totalFrameBytes = selectedFrames.reduce((acc, f) => acc + f.frameLength, 0);
  const resultBytes = new Uint8Array(id3Header.byteLength + totalFrameBytes);

  // Copy ID3v2 metadata if present
  if (id3Header.byteLength > 0) {
    resultBytes.set(id3Header, 0);
  }

  // Copy frame bytes
  let writeOffset = id3Header.byteLength;
  for (const f of selectedFrames) {
    const frameSlice = mp3Bytes.subarray(f.offset, f.offset + f.frameLength);
    resultBytes.set(frameSlice, writeOffset);
    writeOffset += f.frameLength;
  }

  return {
    data: resultBytes,
    modeUsed: 'stream_copy',
    modeDescription: 'MPEG Lossless Stream Copy (Bit-perfect frame extraction; standard MP3 528-sample encoder delay preserved without re-encoding)',
    duration: cutDuration,
    actualStartSec: actualStart,
    actualEndSec: actualEnd,
    fileSizeBytes: resultBytes.byteLength,
  };
}

// ---------------------------------------------------------------------------
// Precision LAME MP3 Re-encoding
// ---------------------------------------------------------------------------

/**
 * Re-encodes a segment of an AudioBuffer to an MP3 file using LAME encoder.
 */
export async function cutMp3ReEncode(
  audioBuffer: AudioBuffer,
  startSec: number,
  endSec: number,
  bitrateKbps = 320,
  onProgress?: (progress: number) => void
): Promise<TrimResult> {
  const sampleRate = audioBuffer.sampleRate;
  const channels = audioBuffer.numberOfChannels;

  const startSample = Math.max(0, Math.floor(startSec * sampleRate));
  const endSample = Math.min(audioBuffer.length, Math.floor(endSec * sampleRate));
  const totalSamples = endSample - startSample;

  if (totalSamples <= 0) {
    throw new Error('Invalid segment duration: start time must be less than end time');
  }

  const cutDuration = totalSamples / sampleRate;

  // Extract PCM float samples for the selected range
  const leftFloat = audioBuffer.getChannelData(0).subarray(startSample, endSample);
  const rightFloat =
    channels > 1
      ? audioBuffer.getChannelData(1).subarray(startSample, endSample)
      : leftFloat;

  // Convert Float32 (-1.0..1.0) to Int16 (-32768..32767)
  const leftInt16 = new Int16Array(totalSamples);
  const rightInt16 = new Int16Array(totalSamples);

  for (let i = 0; i < totalSamples; i++) {
    const sL = Math.max(-1, Math.min(1, leftFloat[i]));
    leftInt16[i] = sL < 0 ? sL * 0x8000 : sL * 0x7fff;

    const sR = Math.max(-1, Math.min(1, rightFloat[i]));
    rightInt16[i] = sR < 0 ? sR * 0x8000 : sR * 0x7fff;
  }

  // Initialize LAME MP3 encoder
  const encoder = new Mp3Encoder(channels > 1 ? 2 : 1, sampleRate, bitrateKbps);
  const mp3DataChunks: Uint8Array[] = [];

  const CHUNK_SIZE = 1152;
  let offset = 0;

  while (offset < totalSamples) {
    const chunkEnd = Math.min(offset + CHUNK_SIZE, totalSamples);
    const lChunk = leftInt16.subarray(offset, chunkEnd);
    const rChunk = rightInt16.subarray(offset, chunkEnd);

    const mp3Buf =
      channels > 1
        ? encoder.encodeBuffer(lChunk, rChunk)
        : encoder.encodeBuffer(lChunk);

    if (mp3Buf.length > 0) {
      mp3DataChunks.push(new Uint8Array(mp3Buf));
    }

    offset += CHUNK_SIZE;

    if (onProgress && offset % (CHUNK_SIZE * 20) === 0) {
      onProgress(Math.min(0.95, offset / totalSamples));
      // Give UI loop a tick to update
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  // Flush remaining buffer
  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3DataChunks.push(new Uint8Array(flushed));
  }

  if (onProgress) onProgress(1.0);

  // Combine chunks into single Uint8Array
  const totalLength = mp3DataChunks.reduce((acc, c) => acc + c.byteLength, 0);
  const result = new Uint8Array(totalLength);
  let pos = 0;
  for (const chunk of mp3DataChunks) {
    result.set(chunk, pos);
    pos += chunk.byteLength;
  }

  return {
    data: result,
    modeUsed: 're_encode',
    modeDescription: `LAME ${bitrateKbps}kbps High-Fidelity MP3 Re-encode (Sample-accurate)`,
    duration: cutDuration,
    actualStartSec: startSec,
    actualEndSec: endSec,
    fileSizeBytes: result.byteLength,
  };
}

// ---------------------------------------------------------------------------
// Unified Audio Trimming Facade
// ---------------------------------------------------------------------------

export async function trimAudio(
  rawBytes: Uint8Array,
  decoded: DecodedAudio,
  options: TrimOptions
): Promise<TrimResult> {
  const { startSec, endSec, mode = 'auto', bitrateKbps = 320, onProgress } = options;

  if (startSec < 0 || endSec <= startSec || endSec > decoded.metadata.duration + 0.05) {
    throw new Error(
      `Invalid time range: ${startSec.toFixed(3)}s - ${endSec.toFixed(3)}s exceeds track duration (${decoded.metadata.duration.toFixed(3)}s)`
    );
  }

  // If user requested stream copy or auto mode on MP3 input:
  if (mode === 'stream_copy' || mode === 'auto') {
    try {
      const streamCopyResult = cutMp3StreamCopy(rawBytes, startSec, endSec);
      if (onProgress) onProgress(1.0);
      return streamCopyResult;
    } catch (err) {
      if (mode === 'stream_copy') {
        throw new Error(`Lossless stream copy failed: ${(err as any)?.message}`);
      }
      console.warn('[AudioCutter] Stream copy not available for this file, falling back to LAME 320kbps re-encoding:', err);
    }
  }

  // Re-encode via Web Audio API + LAME
  return cutMp3ReEncode(
    decoded.audioBuffer,
    startSec,
    endSec,
    bitrateKbps,
    onProgress
  );
}

/**
 * Format seconds to MM:SS.mmm string (e.g. 01:23.450)
 */
export function formatTimeMs(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '00:00.000';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/**
 * Parse MM:SS.mmm or seconds string to numeric seconds
 */
export function parseTimeString(timeStr: string): number | null {
  const clean = timeStr.trim();
  if (!clean) return null;

  // Format MM:SS.mmm or MM:SS
  if (clean.includes(':')) {
    const parts = clean.split(':');
    if (parts.length === 2) {
      const m = parseFloat(parts[0]);
      const s = parseFloat(parts[1]);
      if (!isNaN(m) && !isNaN(s) && m >= 0 && s >= 0) {
        return m * 60 + s;
      }
    }
  }

  // Raw seconds
  const num = parseFloat(clean);
  if (!isNaN(num) && num >= 0) {
    return num;
  }

  return null;
}
