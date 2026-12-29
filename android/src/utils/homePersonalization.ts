import { Track } from '../types/audio';
import { trackIntelligenceService } from '../services/trackIntelligence.service';

export function normalizeArtworkKey(url?: string): string {
  if (!url) return '';
  return url
    .trim()
    .toLowerCase()
    .split('?')[0]
    .replace(/[_/-]?(50x50|100x100|150x150|300x300|500x500|600x600)(bb)?(?=\.|$|\/)/g, '_SIZE');
}

export function normalizeAlbumKey(album?: string): string {
  if (!album) return '';
  const cleaned = album
    .replace(/\(original motion picture soundtrack\)/gi, '')
    .replace(/\(from\s*["'][^"']*["']\)/gi, '')
    .replace(/-\s*(single|ep|ost|tamil|telugu|hindi|malayalam|kannada)\b/gi, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return cleaned === 'single' ? '' : cleaned;
}

export interface DiversityOptions {
  maxPerArtwork?: number;
  maxPerAlbum?: number;
  maxPerArtist?: number;
  excludeIds?: Set<string>;
}

/**
 * Picks up to `limit` tracks while ensuring every card has a unique poster artwork
 * and varied albums/artists so Top Picks never shows duplicate covers.
 */
export function selectVisuallyDiverseTracks(
  candidates: Track[],
  limit: number,
  options: DiversityOptions = {}
): Track[] {
  const maxPerArtwork = options.maxPerArtwork ?? 1;
  const maxPerAlbum = options.maxPerAlbum ?? 1;
  const maxPerArtist = options.maxPerArtist ?? 1;
  const excludeIds = options.excludeIds;

  const seenTrackKeys = new Set<string>();
  const cleanCandidates: Track[] = [];
  for (const t of candidates) {
    if (!t || !t.id || t.id.startsWith('track-sample-')) continue;
    if (excludeIds?.has(t.id)) continue;
    const coreKey = `${(t.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')}_${trackIntelligenceService
      .extractArtists(t.artist || '')
      .primary.toLowerCase()
      .replace(/[^a-z0-9]/g, '')}`;
    if (seenTrackKeys.has(t.id) || (coreKey !== '_' && seenTrackKeys.has(coreKey))) continue;
    seenTrackKeys.add(t.id);
    seenTrackKeys.add(coreKey);
    cleanCandidates.push(t);
  }

  const picked: Track[] = [];
  const pickedIds = new Set<string>();
  const artCounts = new Map<string, number>();
  const albumCounts = new Map<string, number>();
  const artistCounts = new Map<string, number>();

  const runPass = (artistCap: number, albumCap: number, artCap: number) => {
    for (const track of cleanCandidates) {
      if (picked.length >= limit) break;
      if (pickedIds.has(track.id)) continue;

      const artKey = normalizeArtworkKey(track.artwork);
      const albKey = normalizeAlbumKey(track.album);
      const primaryArtist = trackIntelligenceService
        .extractArtists(track.artist || '')
        .primary.toLowerCase()
        .replace(/[^a-z0-9]/g, '');

      if (artKey && (artCounts.get(artKey) || 0) >= artCap) continue;
      if (albKey && (albumCounts.get(albKey) || 0) >= albumCap) continue;
      if (primaryArtist && (artistCounts.get(primaryArtist) || 0) >= artistCap) continue;

      picked.push(track);
      pickedIds.add(track.id);
      if (artKey) artCounts.set(artKey, (artCounts.get(artKey) || 0) + 1);
      if (albKey) albumCounts.set(albKey, (albumCounts.get(albKey) || 0) + 1);
      if (primaryArtist) artistCounts.set(primaryArtist, (artistCounts.get(primaryArtist) || 0) + 1);
    }
  };

  // Pass 1: Strict uniqueness across artwork, album, and artist
  runPass(maxPerArtist, maxPerAlbum, maxPerArtwork);

  // Pass 2: If sparse, relax artist cap to max 2 while still preserving unique posters/albums
  if (picked.length < limit) {
    runPass(Math.max(2, maxPerArtist + 1), maxPerAlbum, maxPerArtwork);
  }

  // Pass 3: If still sparse (e.g. brand new tiny library), relax album cap but keep unique artwork if possible
  if (picked.length < limit) {
    runPass(Math.max(3, maxPerArtist + 2), Math.max(2, maxPerAlbum + 1), maxPerArtwork);
  }

  return picked;
}

export function shuffleWithSeedBias<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface WeightedTasteSeeds {
  seedArtists: string[];
  seedTracks: Track[];
  preferredLanguages: string[];
}

/**
 * Extracts rotating favorite artists, seed tracks, and preferred languages directly
 * from the listener's real liked songs, followed artists, history, and active track.
 */
export function extractWeightedTasteSeeds(params: {
  likedTracks: Track[];
  history: Track[];
  followedArtists: Array<{ id: string; name: string }>;
  currentTrack: Track | null;
}): WeightedTasteSeeds {
  const artistScores = new Map<string, { displayName: string; score: number }>();
  const langScores = new Map<string, number>();

  const bumpArtist = (rawName: string, weight: number) => {
    const primary = trackIntelligenceService.extractArtists(rawName || '').primary?.trim();
    if (!primary || primary.length < 2) return;
    if (/unknown|various|soundtrack|artist/i.test(primary)) return;
    const key = primary.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!key) return;
    const prev = artistScores.get(key);
    artistScores.set(key, {
      displayName: prev?.displayName || primary,
      score: (prev?.score || 0) + weight,
    });
  };

  const bumpLang = (lang?: string, weight = 1) => {
    const clean = (lang || '').trim();
    if (!clean || /all|soundtrack|unknown/i.test(clean)) return;
    langScores.set(clean, (langScores.get(clean) || 0) + weight);
  };

  for (const fa of params.followedArtists || []) {
    bumpArtist(fa.name, 4);
  }
  for (const t of params.likedTracks || []) {
    bumpArtist(t.artist, 3);
    bumpLang(t.language || t.genre, 2);
  }
  for (const t of (params.history || []).slice(0, 25)) {
    bumpArtist(t.artist, 2);
    bumpLang(t.language || t.genre, 1);
  }
  if (params.currentTrack) {
    bumpArtist(params.currentTrack.artist, 4);
    bumpLang(params.currentTrack.language || params.currentTrack.genre, 2);
  }

  // Take top 10 favorite artists and rotate randomly among them so each launch feels fresh
  const topRankedArtists = Array.from(artistScores.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map((entry) => entry.displayName);

  const seedArtists = shuffleWithSeedBias(topRankedArtists).slice(0, 4);

  // Pick 2 distinct rotating seed tracks from user's likes / history
  const candidateSeeds = [
    ...(params.likedTracks || []),
    ...(params.history || []),
    ...(params.currentTrack ? [params.currentTrack] : []),
  ].filter((t) => t && t.id && !t.id.startsWith('track-sample-'));

  const diverseSeedTracks = selectVisuallyDiverseTracks(
    shuffleWithSeedBias(candidateSeeds),
    2,
    { maxPerArtwork: 1, maxPerAlbum: 1, maxPerArtist: 1 }
  );

  const preferredLanguages = Array.from(langScores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([lang]) => lang);

  return {
    seedArtists,
    seedTracks: diverseSeedTracks,
    preferredLanguages,
  };
}
