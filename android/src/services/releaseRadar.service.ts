/**
 * AURA Mobile — Artist Release Radar Service
 * ===========================================
 * Queries verified discographies and catalog releases for followed artists.
 * Enforces:
 *  - Strict bounded requests (up to 8 followed artists at a time)
 *  - 1-hour cache TTL to prevent continuous background polling
 *  - Release deduplication by title + release year + type
 *  - Non-fabricated release chronology based on actual metadata
 */

import { apiClient } from './apiClient';
import { Track, Album } from '../types/audio';
import { FollowedArtist } from '../stores/useLibraryStore';

export interface ReleaseRadarItem {
  id: string;
  title: string;
  artist: string;
  artistId: string;
  artwork: string;
  year?: number;
  releaseType: 'album' | 'single' | 'track';
  track?: Track;
  album?: Album;
  discoveredAt: number;
}

const STORAGE_CACHE_KEY = 'aura_release_radar_cache_v1';
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour bounded cache

interface CachedRadarPayload {
  timestamp: number;
  artistIdsHash: string;
  items: ReleaseRadarItem[];
}

class ReleaseRadarService {
  private memoryCache: CachedRadarPayload | null = null;
  private isFetching = false;

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(STORAGE_CACHE_KEY);
        if (raw) {
          const parsed: CachedRadarPayload = JSON.parse(raw);
          if (Date.now() - parsed.timestamp < CACHE_TTL_MS) {
            this.memoryCache = parsed;
          }
        }
      }
    } catch (e) {
      console.warn('[ReleaseRadar] Could not read cache:', e);
    }
  }

  private persistToStorage(payload: CachedRadarPayload): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(payload));
      }
    } catch (e) {
      console.warn('[ReleaseRadar] Could not persist cache:', e);
    }
  }

  private computeArtistsHash(artists: FollowedArtist[]): string {
    return artists
      .map((a) => a.id)
      .sort()
      .join('|');
  }

  /**
   * Fetches latest releases for followed artists with bounded concurrency and deduplication.
   */
  public async getReleaseRadar(
    followedArtists: FollowedArtist[],
    forceRefresh = false
  ): Promise<ReleaseRadarItem[]> {
    if (!followedArtists || followedArtists.length === 0) {
      return [];
    }

    const artistsHash = this.computeArtistsHash(followedArtists);
    const now = Date.now();

    // Check valid in-memory or storage cache
    if (!forceRefresh && this.memoryCache) {
      if (
        this.memoryCache.artistIdsHash === artistsHash &&
        now - this.memoryCache.timestamp < CACHE_TTL_MS
      ) {
        return this.memoryCache.items;
      }
    }

    if (this.isFetching) {
      return this.memoryCache?.items || [];
    }

    this.isFetching = true;

    try {
      // Bound concurrency: evaluate up to 8 followed artists at a time
      const targetArtists = followedArtists.slice(0, 8);
      const results: ReleaseRadarItem[] = [];
      const seenKeySet = new Set<string>();

      // Fetch artist profiles in bounded chunks
      for (const artist of targetArtists) {
        try {
          const profile = await apiClient.getOnlineArtist(artist.id);
          if (!profile) continue;

          // 1. Check Studio Albums
          const albums = profile.albums || [];
          for (const alb of albums.slice(0, 3)) {
            const dedupKey = `${alb.title.toLowerCase().trim()}_${alb.year || 0}_album`;
            if (!seenKeySet.has(dedupKey)) {
              seenKeySet.add(dedupKey);
              results.push({
                id: `radar_alb_${alb.id}`,
                title: alb.title,
                artist: profile.name,
                artistId: profile.id,
                artwork: alb.artwork || profile.avatar,
                year: alb.year,
                releaseType: 'album',
                album: alb,
                discoveredAt: now,
              });
            }
          }

          // 2. Check Singles & EPs
          const singles = profile.singles || [];
          for (const s of singles.slice(0, 3)) {
            const dedupKey = `${s.title.toLowerCase().trim()}_${s.year || 0}_single`;
            if (!seenKeySet.has(dedupKey)) {
              seenKeySet.add(dedupKey);
              results.push({
                id: `radar_single_${s.id}`,
                title: s.title,
                artist: profile.name,
                artistId: profile.id,
                artwork: s.artwork || profile.avatar,
                year: s.year,
                releaseType: 'single',
                album: s,
                discoveredAt: now,
              });
            }
          }

          // 3. Check Top/New Tracks
          const topTracks = profile.topTracks || [];
          for (const track of topTracks.slice(0, 3)) {
            const dedupKey = `${track.title.toLowerCase().trim()}_${track.artist.toLowerCase().trim()}_track`;
            if (!seenKeySet.has(dedupKey)) {
              seenKeySet.add(dedupKey);
              results.push({
                id: `radar_trk_${track.id}`,
                title: track.title,
                artist: track.artist,
                artistId: profile.id,
                artwork: track.artwork || profile.avatar,
                releaseType: 'track',
                track: track,
                discoveredAt: now,
              });
            }
          }
        } catch (err) {
          console.warn(`[ReleaseRadar] Failed to fetch releases for ${artist.name}:`, err);
        }
      }

      // Sort with newest releases first (higher year first)
      results.sort((a, b) => (b.year || 2024) - (a.year || 2024));

      const payload: CachedRadarPayload = {
        timestamp: now,
        artistIdsHash: artistsHash,
        items: results,
      };

      this.memoryCache = payload;
      this.persistToStorage(payload);

      return results;
    } finally {
      this.isFetching = false;
    }
  }

  public clearCache(): void {
    this.memoryCache = null;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(STORAGE_CACHE_KEY);
      }
    } catch {}
  }
}

export const releaseRadarService = new ReleaseRadarService();
