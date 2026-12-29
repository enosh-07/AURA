import { FLACDecoder } from '@wasm-audio-decoders/flac';
import { OggOpusDecoder } from 'ogg-opus-decoder';

export interface PCMDecodedAudio {
  channelData: Float32Array[];
  samplesDecoded: number;
  sampleRate: number;
  bitDepth?: number;
  numberOfChannels: number;
  duration: number;
  codec: 'FLAC' | 'OPUS';
  errors?: any[];
}

export class PCMDecoderService {
  private static instance: PCMDecoderService | null = null;

  public static getInstance(): PCMDecoderService {
    if (!PCMDecoderService.instance) {
      PCMDecoderService.instance = new PCMDecoderService();
    }
    return PCMDecoderService.instance;
  }

  /**
   * Decodes a FLAC bitstream into raw Float32Array PCM channel samples using WebAssembly libFLAC.
   */
  public async decodeFlac(flacBytes: Uint8Array): Promise<PCMDecodedAudio> {
    if (!flacBytes || flacBytes.byteLength < 4) {
      throw new Error('Invalid FLAC data: buffer is empty or too small.');
    }

    // Verify FLAC magic bytes 'fLaC'
    const magic = String.fromCharCode(flacBytes[0], flacBytes[1], flacBytes[2], flacBytes[3]);
    if (magic !== 'fLaC' && !this.isOggFlac(flacBytes)) {
      throw new Error(`Corrupted FLAC stream: missing 'fLaC' signature (got '${magic}').`);
    }

    const decoder = new FLACDecoder();
    try {
      await decoder.ready;
      const result = await decoder.decodeFile(flacBytes);

      if (!result || result.samplesDecoded === 0 || !result.channelData || result.channelData.length === 0) {
        throw new Error('FLAC decoder produced zero audio samples. Stream may be corrupted.');
      }

      const duration = result.samplesDecoded / result.sampleRate;

      return {
        channelData: result.channelData,
        samplesDecoded: result.samplesDecoded,
        sampleRate: result.sampleRate,
        bitDepth: result.bitDepth,
        numberOfChannels: result.channelData.length,
        duration,
        codec: 'FLAC',
        errors: result.errors,
      };
    } finally {
      try {
        decoder.free();
      } catch {}
    }
  }

  /**
   * Decodes an Ogg Opus stream into raw Float32Array PCM channel samples using WebAssembly libopus.
   */
  public async decodeOpus(opusBytes: Uint8Array): Promise<PCMDecodedAudio> {
    if (!opusBytes || opusBytes.byteLength < 28) {
      throw new Error('Invalid Opus data: buffer is too small to contain Ogg Opus headers.');
    }

    // Check Ogg container header 'OggS'
    const magic = String.fromCharCode(opusBytes[0], opusBytes[1], opusBytes[2], opusBytes[3]);
    if (magic !== 'OggS') {
      throw new Error(`Invalid Opus container: expected 'OggS' header, got '${magic}'.`);
    }

    // Verify it is truly Opus and NOT Ogg Vorbis
    const headerSlice = opusBytes.subarray(0, Math.min(opusBytes.byteLength, 1024));
    let hasOpusHead = false;
    for (let i = 0; i < headerSlice.length - 8; i++) {
      if (
        headerSlice[i] === 0x4f && // 'O'
        headerSlice[i + 1] === 0x70 && // 'p'
        headerSlice[i + 2] === 0x75 && // 'u'
        headerSlice[i + 3] === 0x73 && // 's'
        headerSlice[i + 4] === 0x48 && // 'H'
        headerSlice[i + 5] === 0x65 && // 'e'
        headerSlice[i + 6] === 0x61 && // 'a'
        headerSlice[i + 7] === 0x64 // 'd'
      ) {
        hasOpusHead = true;
        break;
      }
    }

    if (!hasOpusHead) {
      // Check if it is Vorbis
      let isVorbis = false;
      for (let i = 0; i < headerSlice.length - 6; i++) {
        if (
          headerSlice[i] === 0x01 &&
          String.fromCharCode(
            headerSlice[i + 1],
            headerSlice[i + 2],
            headerSlice[i + 3],
            headerSlice[i + 4],
            headerSlice[i + 5],
            headerSlice[i + 6]
          ) === 'vorbis'
        ) {
          isVorbis = true;
          break;
        }
      }
      if (isVorbis) {
        throw new Error('Rejected: The file is an Ogg Vorbis audio stream, not Opus.');
      }
      throw new Error("Invalid Ogg Opus: missing 'OpusHead' identification packet.");
    }

    const decoder = new OggOpusDecoder();
    try {
      await decoder.ready;
      const result = await decoder.decodeFile(opusBytes);

      if (!result || result.samplesDecoded === 0 || !result.channelData || result.channelData.length === 0) {
        throw new Error('Opus decoder produced zero audio samples. File may be malformed.');
      }

      const duration = result.samplesDecoded / result.sampleRate;

      return {
        channelData: result.channelData,
        samplesDecoded: result.samplesDecoded,
        sampleRate: result.sampleRate,
        numberOfChannels: result.channelData.length,
        duration,
        codec: 'OPUS',
        errors: result.errors,
      };
    } finally {
      try {
        decoder.free();
      } catch {}
    }
  }

  private isOggFlac(bytes: Uint8Array): boolean {
    if (bytes.length < 32) return false;
    const isOgg = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'OggS';
    if (!isOgg) return false;
    for (let i = 0; i < Math.min(bytes.length - 4, 128); i++) {
      if (
        bytes[i] === 0x7f &&
        bytes[i + 1] === 0x46 &&
        bytes[i + 2] === 0x4c &&
        bytes[i + 3] === 0x41 &&
        bytes[i + 4] === 0x43
      ) {
        return true;
      }
    }
    return false;
  }
}

export const pcmDecoderService = PCMDecoderService.getInstance();
