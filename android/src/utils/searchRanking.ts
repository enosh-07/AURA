import { Album, Track } from '../types/audio';

const OST_INTENT_TOKENS = new Set([
  'ost',
  'bgm',
  'score',
  'soundtrack',
  'theme',
  'background',
]);

const QUALIFIER_TOKENS = new Set([
  'ost',
  'bgm',
  'score',
  'soundtrack',
  'original',
  'motion',
  'picture',
  'background',
  'album',
  'songs',
  'song',
  'audio',
  'jukebox',
  'full',
  'movie',
]);

const SOUNDTRACK_MATCH_HINTS = [
  'ost',
  'bgm',
  'score',
  'soundtrack',
  'background',
  'theme',
  'original motion picture',
  'instrumental',
];

export interface SearchIntent {
  rawQuery: string;
  normalizedQuery: string;
  allTokens: string[];
  coreTokens: string[];
  coreQuery: string;
  coreNormalized: string;
  hasOstIntent: boolean;
}

export function tokenizeSearchWords(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/&amp;/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Extracts the main title part before subtitle qualifiers like
 * "(Original Background Score)", "- Original Motion Picture Soundtrack", "(Tamil)", "- Single".
 */
export function extractCoreTitle(title: string): string {
  const cleaned = (title || '')
    .replace(/&amp;/g, '&')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s*-\s*(original\s+motion\s+picture\s+soundtrack|original\s+background\s+score|original\s+score|ost|bgm|single|ep|from\s+.*|tamil|telugu|hindi|malayalam|kannada).*$/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || (title || '').trim();
}

export function extractSearchIntent(query: string): SearchIntent {
  const rawQuery = (query || '').trim();
  const allTokens = tokenizeSearchWords(rawQuery);
  const hasOstIntent = allTokens.some((tok) => OST_INTENT_TOKENS.has(tok));
  const stripped = allTokens.filter((tok) => !QUALIFIER_TOKENS.has(tok));
  const coreTokens = stripped.length > 0 ? stripped : allTokens;
  const coreQuery = coreTokens.join(' ');
  return {
    rawQuery,
    normalizedQuery: allTokens.join(''),
    allTokens,
    coreTokens,
    coreQuery,
    coreNormalized: coreTokens.join(''),
    hasOstIntent,
  };
}

function hasWholeWordTokenMatch(haystackTokens: string[], needle: string): boolean {
  return haystackTokens.includes(needle);
}

function computeTokenCoverage(
  needleTokens: string[],
  haystackTokens: string[]
): { exactCount: number; prefixCount: number; ratio: number } {
  if (needleTokens.length === 0) return { exactCount: 0, prefixCount: 0, ratio: 0 };
  let exactCount = 0;
  let prefixCount = 0;
  for (const needle of needleTokens) {
    if (hasWholeWordTokenMatch(haystackTokens, needle)) {
      exactCount++;
    } else if (needle.length >= 4 && haystackTokens.some((h) => h.startsWith(needle))) {
      prefixCount++;
    }
  }
  const weighted = exactCount + prefixCount * 0.55;
  return { exactCount, prefixCount, ratio: weighted / needleTokens.length };
}

function textHasOstCue(text: string): boolean {
  const lower = (text || '').toLowerCase();
  return SOUNDTRACK_MATCH_HINTS.some((hint) => lower.includes(hint));
}

export function scoreAlbumRelevance(album: Album, intent: SearchIntent): { lexical: number; total: number } {
  if (intent.coreTokens.length === 0) return { lexical: 0, total: 0 };

  const titleRaw = album.title || '';
  const artistRaw = album.artist || '';
  const coreTitle = extractCoreTitle(titleRaw);

  const titleTokens = tokenizeSearchWords(titleRaw);
  const coreTitleTokens = tokenizeSearchWords(coreTitle);
  const artistTokens = tokenizeSearchWords(artistRaw);

  const titleNorm = titleTokens.join('');
  const coreTitleNorm = coreTitleTokens.join('');
  const fullPhrase = intent.allTokens.join(' ');
  const corePhrase = intent.coreTokens.join(' ');

  let lexical = 0;

  if (titleNorm === intent.normalizedQuery) {
    lexical += 3800;
  } else if (coreTitleNorm === intent.coreNormalized) {
    lexical += 3400;
  } else if (titleTokens.join(' ').startsWith(fullPhrase + ' ')) {
    lexical += 2400;
  } else if (coreTitleTokens.join(' ').startsWith(corePhrase + ' ')) {
    lexical += 2100;
  }

  const titleCov = computeTokenCoverage(intent.coreTokens, titleTokens);
  const artistCov = computeTokenCoverage(intent.coreTokens, artistTokens);

  if (titleCov.exactCount === intent.coreTokens.length) {
    lexical += 1600;
    // Penalize unrelated extra title words slightly when core title isn't exact (e.g. "Leo" vs "Leo Return of ...")
    const extraWords = Math.max(0, coreTitleTokens.length - intent.coreTokens.length);
    lexical -= Math.min(450, extraWords * 90);
  } else if (titleCov.exactCount > 0 || titleCov.prefixCount > 0) {
    lexical += Math.round(titleCov.ratio * 950);
  } else if (artistCov.exactCount === intent.coreTokens.length) {
    lexical += 550;
  } else if (artistCov.exactCount > 0) {
    lexical += Math.round(artistCov.ratio * 320);
  }

  if (lexical === 0) {
    return { lexical: 0, total: 0 };
  }

  let total = lexical;
  if (intent.hasOstIntent && textHasOstCue(titleRaw)) {
    total += 1200;
  }
  const tc = (album as any).trackCount ?? album.trackIds?.length ?? 0;
  if (tc >= 3) {
    total += 250;
  }
  if ((album.id || '').startsWith('saavn_album_') || (album.id || '').startsWith('itunes_album_')) {
    total += 120;
  }
  return { lexical, total };
}

export function scoreTrackRelevance(track: Track, intent: SearchIntent): { lexical: number; total: number } {
  if (intent.coreTokens.length === 0) return { lexical: 0, total: 0 };

  const titleRaw = track.title || '';
  const albumRaw = track.album || '';
  const artistRaw = track.artist || '';
  const coreTitle = extractCoreTitle(titleRaw);
  const coreAlbum = extractCoreTitle(albumRaw);

  const titleTokens = tokenizeSearchWords(titleRaw);
  const coreTitleTokens = tokenizeSearchWords(coreTitle);
  const albumTokens = tokenizeSearchWords(albumRaw);
  const coreAlbumTokens = tokenizeSearchWords(coreAlbum);
  const artistTokens = tokenizeSearchWords(artistRaw);

  const titleNorm = titleTokens.join('');
  const coreTitleNorm = coreTitleTokens.join('');
  const coreAlbumNorm = coreAlbumTokens.join('');

  let lexical = 0;

  // Title matches
  if (titleNorm === intent.normalizedQuery) {
    lexical += 3400;
  } else if (coreTitleNorm === intent.coreNormalized) {
    lexical += 2900;
  } else if (coreTitleTokens.join(' ').startsWith(intent.coreQuery + ' ')) {
    lexical += 1700;
  } else {
    const titleCov = computeTokenCoverage(intent.coreTokens, titleTokens);
    if (titleCov.exactCount === intent.coreTokens.length) {
      lexical += 1400;
    } else if (titleCov.exactCount > 0 || titleCov.prefixCount > 0) {
      lexical += Math.round(titleCov.ratio * 750);
    }
  }

  // Album matches (crucial for "vikram ost" / "leo" / "jailer 2" soundtrack searches)
  if (coreAlbumNorm === intent.coreNormalized) {
    lexical += 2100;
  } else {
    const albCov = computeTokenCoverage(intent.coreTokens, albumTokens);
    if (albCov.exactCount === intent.coreTokens.length) {
      lexical += 1350;
    } else if (albCov.exactCount > 0 || albCov.prefixCount > 0) {
      lexical += Math.round(albCov.ratio * 600);
    }
  }

  // Artist matches
  const artCov = computeTokenCoverage(intent.coreTokens, artistTokens);
  if (artCov.exactCount === intent.coreTokens.length) {
    lexical += 950;
  } else if (artCov.exactCount > 0) {
    lexical += Math.round(artCov.ratio * 420);
  }

  if (lexical === 0) {
    return { lexical: 0, total: 0 };
  }

  let total = lexical;
  if (intent.hasOstIntent && (textHasOstCue(titleRaw) || textHasOstCue(albumRaw))) {
    total += 1100;
  }
  if ((track.id || '').startsWith('saavn_')) {
    total += 220;
  }
  if ((track.year || 2020) >= 2025) {
    total += 60;
  }
  return { lexical, total };
}

export function rankAndFilterAlbums(albums: Album[], query: string): Album[] {
  const intent = extractSearchIntent(query);
  if (intent.coreTokens.length === 0 || albums.length === 0) return albums;

  const scored = albums.map((album) => ({
    album,
    ...scoreAlbumRelevance(album, intent),
  }));

  const exactTokenMatches = scored.filter((item) => item.lexical >= 1200);
  const strictMatches = scored.filter((item) => item.lexical >= 400);
  const chosen =
    exactTokenMatches.length > 0
      ? exactTokenMatches
      : strictMatches.length > 0
      ? strictMatches
      : scored.filter((item) => item.lexical > 0);
  const pool = chosen.length > 0 ? chosen : scored;

  return pool.sort((a, b) => b.total - a.total).map((item) => item.album);
}

export function rankAndFilterTracks(tracks: Track[], query: string): Track[] {
  const intent = extractSearchIntent(query);
  if (intent.coreTokens.length === 0 || tracks.length === 0) return tracks;

  const scored = tracks.map((track) => ({
    track,
    ...scoreTrackRelevance(track, intent),
  }));

  const exactTokenMatches = scored.filter((item) => item.lexical >= 1200);
  const strictMatches = scored.filter((item) => item.lexical >= 400);
  const chosen =
    exactTokenMatches.length > 0
      ? exactTokenMatches
      : strictMatches.length > 0
      ? strictMatches
      : scored.filter((item) => item.lexical > 0);
  const pool = chosen.length > 0 ? chosen : scored;

  return pool.sort((a, b) => b.total - a.total).map((item) => item.track);
}
