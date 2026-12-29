import { Track } from '../types/audio';

export type TrackMood = 'romantic' | 'energetic' | 'chill' | 'emotional' | 'focus';

export const SUPPORTED_MOODS: Array<{ id: TrackMood; label: string; icon: string }> = [
  { id: 'romantic', label: 'Romantic', icon: 'Heart' },
  { id: 'chill', label: 'Chill', icon: 'Coffee' },
  { id: 'energetic', label: 'Energetic', icon: 'Zap' },
  { id: 'emotional', label: 'Emotional', icon: 'CloudRain' },
  { id: 'focus', label: 'Focus', icon: 'Compass' },
];

/**
 * Classifies a track into a mood category only when reliable metadata or signals support it.
 * Returns null if the track does not meet the classification threshold.
 */
export function classifyTrackMood(track: Partial<Track> | null | undefined): TrackMood | null {
  if (!track) return null;

  // 1. Explicit mood field
  if (track.mood) {
    const m = track.mood.toLowerCase().trim();
    if (m.includes('romance') || m.includes('romantic') || m.includes('love')) return 'romantic';
    if (m.includes('energetic') || m.includes('party') || m.includes('dance') || m.includes('upbeat')) return 'energetic';
    if (m.includes('chill') || m.includes('relax') || m.includes('calm') || m.includes('easy')) return 'chill';
    if (m.includes('emotional') || m.includes('sad') || m.includes('heartbreak') || m.includes('melancholy')) return 'emotional';
    if (m.includes('focus') || m.includes('study') || m.includes('ambient') || m.includes('instrumental')) return 'focus';
  }

  // 2. Audio profile signals if present
  if (track.audioProfile) {
    const { energy, valence, danceability, acousticness } = track.audioProfile;
    if (energy !== null && energy > 0.75 && (danceability === null || danceability > 0.6)) {
      return 'energetic';
    }
    if (acousticness !== null && acousticness > 0.7 && (energy === null || energy < 0.4)) {
      return 'focus';
    }
    if (valence !== null && valence < 0.35 && (energy === null || energy < 0.5)) {
      return 'emotional';
    }
  }

  // 3. BPM thresholds when available
  if (track.bpm && track.bpm > 0) {
    if (track.bpm >= 130) return 'energetic';
    if (track.bpm >= 60 && track.bpm <= 90) {
      // Slow tempo can be chill, romantic, or emotional depending on genre/title
      const combined = `${track.title || ''} ${track.genre || ''}`.toLowerCase();
      if (combined.includes('love') || combined.includes('melody') || combined.includes('kadhal') || combined.includes('prema')) {
        return 'romantic';
      }
      return 'chill';
    }
  }

  // 4. Reliable title and genre contextual markers
  const title = (track.title || '').toLowerCase();
  const genre = (track.genre || '').toLowerCase();
  const combined = `${title} ${genre}`;

  // Romantic markers
  if (
    combined.includes('love') ||
    combined.includes('romance') ||
    combined.includes('kadhal') ||
    combined.includes('prema') ||
    combined.includes('pyaar') ||
    combined.includes('ishq') ||
    combined.includes('duet')
  ) {
    return 'romantic';
  }

  // Energetic markers
  if (
    combined.includes('dance') ||
    combined.includes('party') ||
    combined.includes('edm') ||
    combined.includes('dj') ||
    combined.includes('remix') ||
    combined.includes('mass') ||
    combined.includes('anthem') ||
    combined.includes('power')
  ) {
    return 'energetic';
  }

  // Emotional markers
  if (
    combined.includes('sad') ||
    combined.includes('heartbreak') ||
    combined.includes('breakup') ||
    combined.includes('dard') ||
    combined.includes('tears') ||
    combined.includes('alone') ||
    combined.includes('pain')
  ) {
    return 'emotional';
  }

  // Focus / Ambient markers
  if (
    combined.includes('instrumental') ||
    combined.includes('ambient') ||
    combined.includes('lofi') ||
    combined.includes('piano') ||
    combined.includes('acoustic') ||
    combined.includes('meditation') ||
    combined.includes('theme')
  ) {
    return 'focus';
  }

  // Chill markers
  if (
    combined.includes('chill') ||
    combined.includes('breeze') ||
    combined.includes('unplugged') ||
    combined.includes('serene') ||
    combined.includes('sunset')
  ) {
    return 'chill';
  }

  return null;
}
