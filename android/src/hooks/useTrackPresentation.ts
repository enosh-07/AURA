import { useMemo } from 'react';
import { useAudioStore } from '../stores/useAudioStore';
import { getOptimizedArtworkUrl, generateAuraPlaceholder } from '../utils/artworkHelper';

export interface TrackPresentation {
  track: ReturnType<typeof useAudioStore.getState>['currentTrack'];
  hasTrack: boolean;
  artworkUrl: string;
  qualityBadgeLabel: string;
  isLossless: boolean;
  isHiRes: boolean;
  codec: string;
  bitrate: number;
  channels: number;
  sampleRate: number;
  providerLabel: string;
  artistToken: string;
  spatialMode: string;
  spatialModeLabel: string;
  aacProfile: string;
  aacProfileLabel: string;
}

/**
 * Pure calculation function for track presentation metadata
 */
export function computeTrackPresentation(
  currentTrack: ReturnType<typeof useAudioStore.getState>['currentTrack'],
  actualQuality: ReturnType<typeof useAudioStore.getState>['actualDeliveredQuality'],
  qualityReport: ReturnType<typeof useAudioStore.getState>['audioQualityReport'],
  aacProfile: string,
  streamingPref: string,
  spatialAudioMode: string,
  liveFormat: ReturnType<typeof useAudioStore.getState>['liveStreamFormat']
): TrackPresentation {
  if (!currentTrack) {
    return {
      track: null,
      hasTrack: false,
      artworkUrl: generateAuraPlaceholder('AURA', 'Master Player', '#00e5ff'),
      qualityBadgeLabel: '320k AAC',
      isLossless: false,
      isHiRes: false,
      codec: 'AAC',
      bitrate: 320,
      channels: 2,
      sampleRate: 44100,
      providerLabel: 'AURA Vault',
      artistToken: '',
      spatialMode: 'stereo',
      spatialModeLabel: 'Direct Stereo 2.0',
      aacProfile: 'aac_lc',
      aacProfileLabel: 'AAC-LC Studio Master',
    };
  }

  const isOnlineTrack = !!(
    currentTrack.isOnline ||
    currentTrack.id?.startsWith('saavn_') ||
    currentTrack.id?.startsWith('itunes_') ||
    currentTrack.audioUrl?.includes('/online/')
  );

  const isLossless = !!(
    !isOnlineTrack &&
    (actualQuality?.isGenuineLossless ||
      actualQuality?.isLossless ||
      qualityReport?.source?.isLossless ||
      currentTrack.isLossless ||
      currentTrack.codec === 'FLAC')
  );

  const sampleRate =
    liveFormat?.sampleRate ||
    actualQuality?.sampleRate ||
    qualityReport?.source?.sampleRate ||
    currentTrack.sampleRate ||
    44100;

  const isHiRes = isLossless && (sampleRate >= 88200 || (actualQuality?.bitDepth ?? 16) >= 24);

  const codec = (
    liveFormat?.sampleMimeType && liveFormat.sampleMimeType !== 'uninitialized'
      ? liveFormat.sampleMimeType.includes('flac')
        ? 'FLAC'
        : liveFormat.sampleMimeType.includes('opus')
        ? 'OPUS'
        : liveFormat.sampleMimeType.includes('mp3')
        ? 'MP3'
        : 'AAC'
      : actualQuality?.codec || currentTrack.codec || 'AAC'
  ).toUpperCase();

  const bitrate =
    liveFormat?.bitrate && liveFormat.bitrate > 0
      ? liveFormat.bitrate
      : actualQuality?.bitrate || currentTrack.bitrate || 320;

  const channels = liveFormat?.channelCount || actualQuality?.channels || currentTrack.channels || 2;

  // Quality Badge computation — zero fake "320k MASTER" labels
  let qualityBadgeLabel = `${bitrate}k ${codec}`;
  if (isLossless) {
    qualityBadgeLabel = isHiRes ? 'HI-RES' : 'LOSSLESS';
  } else if (streamingPref === 'LOW' || actualQuality?.qualityTier === 'LOW' || bitrate <= 100) {
    qualityBadgeLabel = '90k AAC';
  } else if (streamingPref === 'STANDARD' || actualQuality?.qualityTier === 'STANDARD' || (bitrate > 100 && bitrate <= 192)) {
    qualityBadgeLabel = '160k AAC';
  } else if (isOnlineTrack || streamingPref === 'HIGH' || streamingPref === 'AUTO' || actualQuality?.qualityTier === 'HIGH') {
    qualityBadgeLabel = codec === 'MP3' ? '320k MP3' : '320k AAC';
  } else {
    qualityBadgeLabel = `${bitrate}k ${codec}`;
  }

  const artworkUrl =
    getOptimizedArtworkUrl(currentTrack.artwork) ||
    generateAuraPlaceholder(currentTrack.title, currentTrack.artist, '#00e5ff');

  const providerLabel = currentTrack.isLocal
    ? 'Local Audio Vault'
    : currentTrack.id.startsWith('saavn_')
    ? 'AURA Online Catalogue'
    : currentTrack.id.startsWith('itunes_')
    ? 'AURA Online Preview'
    : currentTrack.id.startsWith('audius_')
    ? 'Audius Decentralized Network'
    : 'AURA Master Stream';

  const artistToken =
    currentTrack.artistId ||
    `artist_${encodeURIComponent(currentTrack.artist)}__${encodeURIComponent(currentTrack.artist)}`;

  const spatialModeLabel =
    spatialAudioMode === 'dolby_atmos_binaural' ? '3D Binaural Soundstage' : 'Direct Stereo 2.0';

  const aacProfileLabel =
    aacProfile === 'xhe_aac'
      ? 'xHE-AAC (DRC Normalization)'
      : aacProfile === 'alac_lossless'
      ? 'ALAC Lossless 24b/192k Master'
      : aacProfile === 'he_aac_sbr'
      ? 'HE-AAC v1/v2 SBR Data Saver'
      : 'AAC-LC 320k Studio Master';

  return {
    track: currentTrack,
    hasTrack: true,
    artworkUrl,
    qualityBadgeLabel,
    isLossless,
    isHiRes,
    codec,
    bitrate,
    channels,
    sampleRate,
    providerLabel,
    artistToken,
    spatialMode: spatialAudioMode,
    spatialModeLabel,
    aacProfile,
    aacProfileLabel,
  };
}

/**
 * Direct non-hook snapshot getter for testing or imperatively querying presentation
 */
export function getTrackPresentationSnapshot(): TrackPresentation {
  const s = useAudioStore.getState();
  return computeTrackPresentation(
    s.currentTrack,
    s.actualDeliveredQuality,
    s.audioQualityReport,
    s.aacProfile,
    s.streamingQualityPreference,
    s.spatialAudioMode,
    s.liveStreamFormat
  );
}

/**
 * Reactive React hook for components
 */
export function useTrackPresentation(): TrackPresentation {
  const currentTrack = useAudioStore((s) => s.currentTrack);
  const actualQuality = useAudioStore((s) => s.actualDeliveredQuality);
  const qualityReport = useAudioStore((s) => s.audioQualityReport);
  const aacProfile = useAudioStore((s) => s.aacProfile);
  const streamingPref = useAudioStore((s) => s.streamingQualityPreference);
  const spatialAudioMode = useAudioStore((s) => s.spatialAudioMode);
  const liveFormat = useAudioStore((s) => s.liveStreamFormat);

  return useMemo(
    () =>
      computeTrackPresentation(
        currentTrack,
        actualQuality,
        qualityReport,
        aacProfile,
        streamingPref,
        spatialAudioMode,
        liveFormat
      ),
    [currentTrack, actualQuality, qualityReport, aacProfile, streamingPref, spatialAudioMode, liveFormat]
  );
}
