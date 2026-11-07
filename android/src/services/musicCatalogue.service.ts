/**
 * AURA Music Catalogue Indexing & Aggregation Service
 *
 * Implements a large-scale, canonical music index that aggregates tracks,
 * albums, and artists across multiple providers (JioSaavn, iTunes, Local)
 * with confidence-weighted deduplication and multi-language candidate pools.
 */

import { Track, Album, Artist } from '../types/audio';
import {
  CanonicalArtist,
  CanonicalAlbum,
  TrendMarket,
} from '../types/musicDiscovery.types';
import { trackIntelligenceService } from './trackIntelligence.service';
import { apiClient } from './apiClient';
import { idbService } from './idbStorage';

export class MusicCatalogueService {
  private static instance: MusicCatalogueService | null = null;
  private canonicalTracks: Map<string, Track> = new Map();
  private canonicalArtists: Map<string, CanonicalArtist> = new Map();
  private canonicalAlbums: Map<string, CanonicalAlbum> = new Map();
  private isIndexing = false;
  private lastIndexedAt: number = 0;
  private readonly INDEX_TTL_MS = 30 * 60 * 1000; // 30 minutes

  private constructor() {}

  public static getInstance(): MusicCatalogueService {
    if (!MusicCatalogueService.instance) {
      MusicCatalogueService.instance = new MusicCatalogueService();
    }
    return MusicCatalogueService.instance;
  }

  /**
   * Generates a canonical artist identifier.
   */
  public generateArtistId(name: string): string {
    const clean = trackIntelligenceService.normalizeString(name);
    return `artist_${clean || 'unknown'}`;
  }

  /**
   * Generates a canonical album identifier.
   */
  public generateAlbumId(title: string, artist: string, year?: number): string {
    const cleanTitle = trackIntelligenceService.normalizeString(title);
    const cleanArtist = trackIntelligenceService.normalizeString(artist);
    const yr = year || 2024;
    return `album_${cleanTitle}__${cleanArtist}_${yr}`;
  }

  /**
   * Indexes a single track into the canonical catalogue.
   * Merges provider metadata without clobbering existing verified fields.
   */
  public indexTrack(track: Track): Track {
    if (!track || !track.id) return track;

    const canonicalId = trackIntelligenceService.resolveCanonicalTrackId(track);
    const existing = this.canonicalTracks.get(canonicalId);

    if (existing) {
      // Merge audio streams and metadata
      if (!existing.audioUrl && track.audioUrl) {
        existing.audioUrl = track.audioUrl;
      }
      if (!existing.artwork && track.artwork) {
        existing.artwork = track.artwork;
      }
      if (!existing.year && track.year) {
        existing.year = track.year;
      }
      return existing;
    }

    const normalizedTrack: Track = {
      ...track,
      id: track.id,
      title: trackIntelligenceService.cleanTitle(track.title),
      artist: track.artist || 'Unknown Artist',
      album: track.album || 'Single',
      genre: track.genre || 'Soundtrack',
      duration: Math.max(0, Math.round(track.duration || 210)),
      artwork: track.artwork || '',
      audioUrl: track.audioUrl || '',
    };

    this.canonicalTracks.set(canonicalId, normalizedTrack);

    // Also index the primary artist
    const { primary, all } = trackIntelligenceService.extractArtists(track.artist);
    this.indexArtist(primary, all, track.artwork, track.genre, track.language);

    return normalizedTrack;
  }

  /**
   * Indexes an artist into the canonical artist directory.
   */
  public indexArtist(
    primaryName: string,
    alternateNames: string[] = [],
    avatarUrl = '',
    genre = 'Soundtrack',
    language = ''
  ): CanonicalArtist {
    const artistId = this.generateArtistId(primaryName);
    const existing = this.canonicalArtists.get(artistId);

    if (existing) {
      if (!existing.avatar_url && avatarUrl) existing.avatar_url = avatarUrl;
      if (genre && !existing.genres.includes(genre)) existing.genres.push(genre);
      if (language && !existing.languages.includes(language)) existing.languages.push(language);
      return existing;
    }

    const newArtist: CanonicalArtist = {
      canonical_artist_id: artistId,
      name: primaryName,
      alternate_names: Array.from(new Set(alternateNames)),
      avatar_url: avatarUrl,
      genres: genre ? [genre] : ['Soundtrack'],
      languages: language ? [language] : [],
      verified: true,
      provider_ids: {},
      discography_summary: {
        album_count: 0,
        single_count: 0,
        ep_count: 0,
        soundtrack_count: 0,
        total_tracks: 0,
        is_complete: false,
        last_synced_utc: new Date().toISOString(),
      },
      related_artist_ids: [],
      updated_at: new Date().toISOString(),
    };

    this.canonicalArtists.set(artistId, newArtist);
    return newArtist;
  }

  /**
   * Harvests and indexes a large candidate pool across regional markets.
   * Retrieves hundreds of tracks to prevent empty or sparse 2-3 track recommendation widgets.
   */
  public async populateMultiMarketCatalogue(force = false): Promise<Track[]> {
    if (this.canonicalTracks.size >= 120 && !force && Date.now() - this.lastIndexedAt < this.INDEX_TTL_MS) {
      return Array.from(this.canonicalTracks.values());
    }

    if (this.isIndexing) {
      return Array.from(this.canonicalTracks.values());
    }

    this.isIndexing = true;

    const queries: Array<{ q: string; lang: string }> = [
      { q: 'trending hits', lang: 'All' },
      { q: 'telugu hits pushpa rrr devara thaman', lang: 'Telugu' },
      { q: 'tamil hits leo jailer anirudh vijay', lang: 'Tamil' },
      { q: 'hindi hits arijit singh pritam bollywood', lang: 'Hindi' },
      { q: 'punjabi hits sidhu moosewala diljit dosanjh', lang: 'Punjabi' },
      { q: 'malayalam hits sushin shyam avesham', lang: 'Malayalam' },
      { q: 'kannada hits kgf charlie ravi basrur', lang: 'Kannada' },
      { q: 'billboard top international hits the weeknd', lang: 'English' },
      { q: 'all time classics a r rahman ilaiyaraaja', lang: 'All' },
      { q: 'lo-fi chill beats focus flow synthwave', lang: 'All' },
    ];

    try {
      const results = await Promise.allSettled(
        queries.map(async ({ q, lang }) => {
          try {
            const bundle = await apiClient.searchOnlineCatalog(q, lang, 25);
            return bundle?.tracks || [];
          } catch {
            return [];
          }
        })
      );

      for (const res of results) {
        if (res.status === 'fulfilled' && Array.isArray(res.value)) {
          for (const track of res.value) {
            this.indexTrack(track);
          }
        }
      }

      this.lastIndexedAt = Date.now();
    } catch (err) {
      console.warn('[MusicCatalogue] Populate error:', err);
    } finally {
      this.isIndexing = false;
    }

    return Array.from(this.canonicalTracks.values());
  }

  /**
   * Retrieves all canonical tracks currently indexed.
   */
  public getAllTracks(): Track[] {
    return Array.from(this.canonicalTracks.values());
  }

  /**
   * Filters catalogue by genre, language, market, or search keyword.
   */
  public searchCatalogue(
    query: string,
    filter?: { language?: string; genre?: string; minYear?: number }
  ): Track[] {
    const normQ = trackIntelligenceService.normalizeString(query);
    const all = Array.from(this.canonicalTracks.values());

    return all.filter((t) => {
      if (normQ) {
        const normTitle = trackIntelligenceService.normalizeString(t.title);
        const normArtist = trackIntelligenceService.normalizeString(t.artist);
        const normAlbum = trackIntelligenceService.normalizeString(t.album);
        const matches = normTitle.includes(normQ) || normArtist.includes(normQ) || normAlbum.includes(normQ);
        if (!matches) return false;
      }

      if (filter?.language && filter.language !== 'All') {
        const tLang = (t.language || '').toLowerCase();
        if (tLang !== filter.language.toLowerCase()) return false;
      }

      if (filter?.genre && filter.genre !== 'All') {
        const tGenre = (t.genre || '').toLowerCase();
        if (!tGenre.includes(filter.genre.toLowerCase())) return false;
      }

      if (filter?.minYear && t.year && t.year < filter.minYear) {
        return false;
      }

      return true;
    });
  }

  public getTrackCount(): number {
    return this.canonicalTracks.size;
  }

  public getArtistCount(): number {
    return this.canonicalArtists.size;
  }

  public clearCatalogue(): void {
    this.canonicalTracks.clear();
    this.canonicalArtists.clear();
    this.canonicalAlbums.clear();
  }
}

export const musicCatalogueService = MusicCatalogueService.getInstance();
