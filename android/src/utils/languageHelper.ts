import { Track } from '../types/audio';

export type SupportedLanguage =
  | 'Telugu'
  | 'Tamil'
  | 'Hindi'
  | 'Malayalam'
  | 'Kannada'
  | 'Punjabi'
  | 'English'
  | 'unknown';

export const SUPPORTED_LANGUAGES: SupportedLanguage[] = [
  'Telugu',
  'Tamil',
  'Hindi',
  'Malayalam',
  'Kannada',
  'Punjabi',
  'English',
];

// Verified composer & primary artist language associations
const ARTIST_LANGUAGE_MAP: Record<string, SupportedLanguage> = {
  // Telugu
  'devi sri prasad': 'Telugu',
  'dsp': 'Telugu',
  'thaman s': 'Telugu',
  's. thaman': 'Telugu',
  'm. m. keeravani': 'Telugu',
  'm.m. keeravani': 'Telugu',
  'm.m. keeravaani': 'Telugu',
  'ram miriyala': 'Telugu',
  'anurag kulkarni': 'Telugu',
  'sid sriram telugu': 'Telugu',
  'mangli': 'Telugu',

  // Tamil
  'anirudh ravichander': 'Tamil',
  'anirudh': 'Tamil',
  'yuvan shankar raja': 'Tamil',
  'ilaiyaraaja': 'Tamil',
  'ilayaraja': 'Tamil',
  'harris jayaraj': 'Tamil',
  'd. imman': 'Tamil',
  'santhosh narayanan': 'Tamil',
  'g.v. prakash kumar': 'Tamil',
  'hiphop tamizha': 'Tamil',

  // Hindi
  'arijit singh': 'Hindi',
  'pritam': 'Hindi',
  'vishal-shekhar': 'Hindi',
  'amit trivedi': 'Hindi',
  'sachin-jigar': 'Hindi',
  'neha kakkar': 'Hindi',
  'badshah': 'Hindi',
  'kumar sanu': 'Hindi',
  'alka yagnik': 'Hindi',
  'udit narayan': 'Hindi',
  'sonu nigam': 'Hindi',
  'shreya ghoshal hindi': 'Hindi',

  // Malayalam
  'sushin shyam': 'Malayalam',
  'hesham abdul wahab': 'Malayalam',
  'jakes bejoy': 'Malayalam',
  'shaan rahman': 'Malayalam',
  'deepak dev': 'Malayalam',
  'gopi sundar': 'Malayalam',
  'vishnu vijay': 'Malayalam',

  // Kannada
  'ravi basrur': 'Kannada',
  'charan raj': 'Kannada',
  'arjun janya': 'Kannada',
  'v. harikrishna': 'Kannada',
  'vijay prakash': 'Kannada',
  'sadhu kokila': 'Kannada',

  // Punjabi
  'sidhu moosewala': 'Punjabi',
  'diljit dosanjh': 'Punjabi',
  'ap dhillon': 'Punjabi',
  'karan aujla': 'Punjabi',
  'shubh': 'Punjabi',
  'guru randhawa': 'Punjabi',
  'b praak': 'Punjabi',

  // English
  'the weeknd': 'English',
  'taylor swift': 'English',
  'drake': 'English',
  'ed sheeran': 'English',
  'dua lipa': 'English',
  'billie eilish': 'English',
  'post malone': 'English',
  'bruno mars': 'English',
  'adele': 'English',
  'coldplay': 'English',
};

/**
 * Resolves or accurately infers the language of a track from reliable metadata.
 * Returns 'unknown' if no reliable signals are available.
 */
export function resolveTrackLanguage(track: Partial<Track> | null | undefined): SupportedLanguage {
  if (!track) return 'unknown';

  // 1. Explicit language field
  const explicit = (track.language || '').trim().toLowerCase();
  if (explicit) {
    for (const lang of SUPPORTED_LANGUAGES) {
      if (lang.toLowerCase() === explicit) return lang;
    }
  }

  // 2. Check genre field (JioSaavn often sets genre to the song language)
  const genre = (track.genre || '').trim().toLowerCase();
  if (genre) {
    for (const lang of SUPPORTED_LANGUAGES) {
      if (lang.toLowerCase() === genre) return lang;
    }
    if (genre.includes('telugu') || genre.includes('tollywood')) return 'Telugu';
    if (genre.includes('tamil') || genre.includes('kollywood')) return 'Tamil';
    if (genre.includes('hindi') || genre.includes('bollywood')) return 'Hindi';
    if (genre.includes('malayalam') || genre.includes('mollywood')) return 'Malayalam';
    if (genre.includes('kannada') || genre.includes('sandalwood')) return 'Kannada';
    if (genre.includes('punjabi')) return 'Punjabi';
    if (genre.includes('english') || genre.includes('western pop')) return 'English';
  }

  // 3. Check album or title tags for regional keywords
  const title = (track.title || '').toLowerCase();
  const album = (track.album || '').toLowerCase();
  const combined = `${title} ${album}`;
  if (combined.includes('telugu')) return 'Telugu';
  if (combined.includes('tamil')) return 'Tamil';
  if (combined.includes('hindi')) return 'Hindi';
  if (combined.includes('malayalam')) return 'Malayalam';
  if (combined.includes('kannada')) return 'Kannada';
  if (combined.includes('punjabi')) return 'Punjabi';

  // 4. Primary artist / composer lookup
  const artist = (track.artist || '').toLowerCase().trim();
  if (artist && ARTIST_LANGUAGE_MAP[artist]) {
    return ARTIST_LANGUAGE_MAP[artist];
  }
  // Check substring artist matches
  for (const [key, lang] of Object.entries(ARTIST_LANGUAGE_MAP)) {
    if (artist.includes(key)) {
      return lang;
    }
  }

  return 'unknown';
}
