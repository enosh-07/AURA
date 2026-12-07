/**
 * AURA Track Intelligence & Catalogue Normalisation Service
 *
 * Implements canonical track identity resolution and feature extraction.
 *
 * Key Principles:
 * 1. Tracks from multiple providers (JioSaavn, iTunes, Local, R2) are resolved
 *    to a single canonical identity based on title, artist, album, and duration tolerance.
 * 2. Never merge two tracks solely because titles match (artist and duration check required).
 * 3. Never invent acoustic features (BPM, energy, valence, danceability). When unverified,
 *    fields remain undefined/null with confidence=0.
 * 4. Recommendation identity is decoupled from playable stream URLs.
 */

import { Track } from '../types/audio';
import { CanonicalTrackFeatures } from '../types/recommendationEngine.types';
import { resolveTrackLanguage } from '../utils/languageHelper';

export class TrackIntelligenceService {
  private static instance: TrackIntelligenceService | null = null;
  private canonicalCache: Map<string, CanonicalTrackFeatures> = new Map();
  private readonly DURATION_TOLERANCE_SEC = 3;

  private constructor() {}

  public static getInstance(): TrackIntelligenceService {
    if (!TrackIntelligenceService.instance) {
      TrackIntelligenceService.instance = new TrackIntelligenceService();
    }
    return TrackIntelligenceService.instance;
  }

  private static readonly VERIFIED_ARTISTS = new Set([
    'anirudhravichander',
    'anirudh',
    'saiabhyankar',
    'arrahman',
    'harrisjayaraj',
    'yuvanshankarraja',
    'yuvan',
    'sidsriram',
    'santhoshnarayanan',
    'gvprakashkumar',
    'gvprakash',
    'ilaiyaraaja',
    'ilayaraja',
    'dimman',
    'hiphoptamizha',
    'shankarmahadevan',
    'kschithra',
    'spbalasubrahmanyam',
    'spb',
    'shreyaghoshal',
    'vijayantony',
    'seanroldan',
    'thamans',
    'sthaman',
    'ssthaman',
    'thaman',
    'devisriprasad',
    'dsp',
    'leonjames',
    'vivekmervin',
    'pradeepkumar',
    'sushinshyam',
    'deepakblue',
    'jonitagandhi',
    'badshah',
    'arijitsingh',
    'diljitdosanjh',
    'nehakakkar',
    'armaanmalik',
    'vishalshekhar',
    'pritam',
    'sachinjigar',
    'amittrivedi',
    'atifaslam',
    'darshanraval',
    'kk',
    'sonunigam',
    'sunidhichauhan',
    'shaan',
    'uditnarayan',
    'kumarsanu',
    'alkayagnik',
    'latamangeshkar',
    'mohammedrafi',
    'kishorekumar',
    'ashabhosle',
    'hariharan',
    'unnimenon',
    'sujatha',
    'swarnalatha',
    'chinmayi',
    'shwetamohan',
    'andreajeremiah',
    'dhanush',
    'silambarasantr',
    'str',
    'heshemabdulwahab',
    'samcs',
    'ghibran',
    'dharankumar',
    'theweeknd',
    'taylorswift',
    'billieeilish',
    'edsheeran',
    'drake',
    'dualipa',
    'brunomars',
    'coldplay',
    'imaginedragons',
    'postmalone',
    'arianagrande',
    'justinbieber',
    'kendricklamar',
    'eminem',
    'adele',
  ]);

  private static readonly IMPOSTER_KEYWORDS =
    /\b(fan|fans|status|remix|remixes|club|dj|mashup|edit|slowed|reverb|cover|tribute|parody|lyrics|bgm|loop|leaks|unofficial|mix|beats|whatsapp|shorts|reels)\b/i;

  private static readonly ARTIST_ALIASES: Record<string, string> = {
    'ssthaman': 'Thaman S',
    'sthaman': 'Thaman S',
    'thamans': 'Thaman S',
    'thaman': 'Thaman S',
    'anirudh': 'Anirudh Ravichander',
    'anirudhravichander': 'Anirudh Ravichander',
    'arrahman': 'A.R. Rahman',
    'rahman': 'A.R. Rahman',
    'gvprakash': 'G.V. Prakash Kumar',
    'gvprakashkumar': 'G.V. Prakash Kumar',
    'dsp': 'Devi Sri Prasad',
    'devisriprasad': 'Devi Sri Prasad',
    'yuvan': 'Yuvan Shankar Raja',
    'yuvanshankar': 'Yuvan Shankar Raja',
    'yuvanshankarraja': 'Yuvan Shankar Raja',
    'u1': 'Yuvan Shankar Raja',
    'harris': 'Harris Jayaraj',
    'harrisjayaraj': 'Harris Jayaraj',
    'saiabhyankar': 'Sai Abhyankkar',
    'saiabhyankkar': 'Sai Abhyankkar',
    'santhoshnarayanan': 'Santhosh Narayanan',
    'sana': 'Santhosh Narayanan',
    'sidsriram': 'Sid Sriram',
    'sushinshyam': 'Sushin Shyam',
    'spb': 'S.P. Balasubrahmanyam',
    'spbalasubrahmanyam': 'S.P. Balasubrahmanyam',
    'dimman': 'D. Imman',
    'hiphoptamizha': 'Hiphop Tamizha',
    'ilaiyaraaja': 'Ilaiyaraaja',
    'ilayaraja': 'Ilaiyaraaja',
  };

  public resolveArtistAlias(name?: string): string {
    if (!name) return '';
    const norm = this.normalizeString(name);
    return TrackIntelligenceService.ARTIST_ALIASES[norm] || name.trim();
  }

  public isVerifiedArtist(artistName?: string): boolean {
    if (!artistName || artistName.trim().length < 2) return false;
    const clean = artistName.trim();
    if (TrackIntelligenceService.IMPOSTER_KEYWORDS.test(clean)) return false;
    const norm = this.normalizeString(clean);
    if (!norm) return false;
    if (TrackIntelligenceService.VERIFIED_ARTISTS.has(norm)) return true;
    for (const v of TrackIntelligenceService.VERIFIED_ARTISTS) {
      if (v.length >= 4 && (norm.startsWith(v) || v.startsWith(norm))) {
        return true;
      }
    }
    return false;
  }

  /**
   * Cleans title string by stripping common noise patterns:
   * e.g. "(Official Video)", "[Lyrics]", "(From ...)", "- Remastered", etc.
   */
  public cleanTitle(title?: string): string {
    if (!title) return '';
    return title
      .replace(/\s*[\(\[](official\s*(video|audio|music\s*video|lyric\s*video|remastered|version)?|lyrics?|full\s*song|hd|4k|from\s*["'].*?["'])[\)\]]/gi, '')
      .replace(/\s*-\s*(remastered|official\s*audio|bonus\s*track)/gi, '')
      .trim();
  }

  /**
   * Normalizes strings to lowercase alphanumeric for reliable matching.
   */
  public normalizeString(str?: string): string {
    if (!str) return '';
    return str
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Strip diacritics
      .replace(/[^a-z0-9]/g, '');
  }

  /**
   * Extracts primary artist and all contributing artists from track metadata.
   */
  public extractArtists(artistString?: string): { primary: string; all: string[] } {
    if (!artistString || artistString.trim() === '') {
      return { primary: 'Unknown Artist', all: ['Unknown Artist'] };
    }

    // Split on common delimiters: feat., ft., &, with, vs., commas, semicolons
    const rawTokens = artistString.split(/(?:,\s*|\s+(?:feat\.|ft\.|&|with|vs\.|and)\s+)/i);
    const artists = rawTokens
      .map((t) => t.trim())
      .filter((t) => t.length > 0 && !t.match(/^(feat|ft|with|and)$/i));

    const primary = artists[0] || 'Unknown Artist';
    return {
      primary,
      all: artists.length > 0 ? Array.from(new Set(artists)) : [primary],
    };
  }

  /**
   * Resolves canonical track ID using normalized title, primary artist, and duration bucket.
   * Duration is quantized to 3-second buckets to handle minor provider encoding differences.
   */
  public resolveCanonicalTrackId(track: Track): string {
    if (!track) return 'canon_unknown';

    const cleaned = this.cleanTitle(track.title);
    const normTitle = this.normalizeString(cleaned);
    const { primary } = this.extractArtists(track.artist);
    const normArtist = this.normalizeString(primary);

    // 3-second quantization bucket (e.g. 238s -> bucket 79)
    const durSec = Math.max(0, Math.round(track.duration || 0));
    const durBucket = Math.floor(durSec / this.DURATION_TOLERANCE_SEC);

    return `canon_${normTitle}__${normArtist}_b${durBucket}`;
  }

  /**
   * Verifies if two tracks are identical recordings across providers.
   * Requires matching title, matching primary artist, and duration within tolerance.
   */
  public areTracksEquivalent(trackA: Track, trackB: Track): boolean {
    if (!trackA || !trackB) return false;
    if (trackA.id === trackB.id) return true;

    const normA = this.normalizeString(this.cleanTitle(trackA.title));
    const normB = this.normalizeString(this.cleanTitle(trackB.title));
    if (!normA || !normB || normA !== normB) return false;

    const artA = this.extractArtists(trackA.artist);
    const artB = this.extractArtists(trackB.artist);
    const normArtA = this.normalizeString(artA.primary);
    const normArtB = this.normalizeString(artB.primary);

    const artistMatch =
      normArtA === normArtB ||
      artA.all.some((a) => artB.all.some((b) => this.normalizeString(a) === this.normalizeString(b)));

    if (!artistMatch) return false;

    // Duration tolerance check: if both have durations, must be within 4 seconds
    const durA = trackA.duration || 0;
    const durB = trackB.duration || 0;
    if (durA > 0 && durB > 0) {
      if (Math.abs(durA - durB) > 4) return false;
    }

    return true;
  }

  /**
   * Builds canonical track features from legitimate available metadata.
   * Does NOT invent missing acoustic features. Unverified features remain undefined.
   */
  public extractTrackFeatures(track: Track): CanonicalTrackFeatures {
    const canonicalId = this.resolveCanonicalTrackId(track);

    // Return cached if available
    const cached = this.canonicalCache.get(canonicalId);
    if (cached) {
      // Merge new provider ID into existing canonical record
      this.enrichProviderId(cached, track);
      return cached;
    }

    const { primary, all } = this.extractArtists(track.artist);
    const cleanedTitle = this.cleanTitle(track.title);
    const normTitle = this.normalizeString(cleanedTitle);

    // Genres: legitimate track genre if available
    const genres: string[] = [];
    if (track.genre && track.genre.trim() !== '') {
      genres.push(track.genre.trim());
    }

    // Languages: resolve via existing language helper
    const lang = resolveTrackLanguage(track);
    const languages: string[] = lang !== 'unknown' ? [lang] : [];

    // Verified acoustic characteristics: Only use if legitimately present
    const hasVerifiedBpm = typeof track.bpm === 'number' && track.bpm > 40 && track.bpm < 240;
    const tempo = hasVerifiedBpm ? track.bpm : undefined;

    // Feature source classification
    let featureSource: CanonicalTrackFeatures['feature_source'] = 'provider_catalog';
    if (track.isLocal) {
      featureSource = 'verified_metadata';
    }

    const providerKey = track.isLocal
      ? 'local'
      : track.id.startsWith('saavn_')
      ? 'jiosaavn'
      : track.id.startsWith('itunes_')
      ? 'itunes'
      : 'aura';

    const features: CanonicalTrackFeatures = {
      canonical_track_id: canonicalId,
      title: cleanedTitle || track.title || 'Unknown Title',
      normalized_title: normTitle,
      artists: all,
      primary_artist: primary,
      album: track.album || undefined,
      genres,
      languages,
      duration_ms: Math.round((track.duration || 0) * 1000),
      release_date: track.year ? `${track.year}-01-01` : undefined,
      tempo,
      // Unverified acoustic features intentionally left undefined per strict spec
      energy: undefined,
      danceability: undefined,
      valence: undefined,
      acousticness: undefined,
      instrumentalness: undefined,
      loudness: undefined,
      feature_source: featureSource,
      confidence: {
        tempo: hasVerifiedBpm ? 0.9 : 0.0,
        genres: genres.length > 0 ? 0.85 : 0.0,
        mood: track.mood ? 0.75 : 0.0,
        overall: (hasVerifiedBpm ? 0.4 : 0.0) + (genres.length > 0 ? 0.35 : 0.0) + (languages.length > 0 ? 0.25 : 0.0),
      },
      provider_ids: {
        [providerKey]: track.id,
      },
      updated_at: new Date().toISOString(),
    };

    this.canonicalCache.set(canonicalId, features);
    return features;
  }

  private enrichProviderId(canonical: CanonicalTrackFeatures, track: Track): void {
    const providerKey = track.isLocal
      ? 'local'
      : track.id.startsWith('saavn_')
      ? 'jiosaavn'
      : track.id.startsWith('itunes_')
      ? 'itunes'
      : 'aura';
    canonical.provider_ids[providerKey] = track.id;
  }

  public clearCache(): void {
    this.canonicalCache.clear();
  }
}

export const trackIntelligenceService = TrackIntelligenceService.getInstance();
