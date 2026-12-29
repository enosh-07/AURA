import { get, set, del } from 'idb-keyval';
import { Track, Playlist, ListeningSession } from '../types/audio';

const STORAGE_KEYS = {
  LOCAL_TRACKS: 'aura_local_tracks',
  GUEST_LIKED_SONGS: 'aura_guest_liked_songs',
  GUEST_LIKED_TRACKS: 'aura_guest_liked_tracks_entities',
  PENDING_LIKE_MUTATIONS: 'aura_pending_like_mutations',
  DOWNLOAD_MANIFEST: 'aura_download_manifest',
  GUEST_PLAYLISTS: 'aura_guest_playlists',
  LEGACY_LIKED_SONGS: 'aura_liked_songs',
  LEGACY_PLAYLISTS: 'aura_playlists',
  HISTORY: 'aura_listening_history',
  PREFERENCES: 'aura_user_preferences',
};

export interface PendingLikeMutation {
  trackId: string;
  liked: boolean;
  trackMeta?: any;
  timestamp: number;
}

const inMemoryFallback = new Map<string, any>();
const safeGet = async <T>(key: string): Promise<T | undefined> => {
  if (typeof indexedDB === 'undefined') return inMemoryFallback.get(key);
  try {
    return await get<T>(key);
  } catch {
    return inMemoryFallback.get(key);
  }
};
const safeSet = async (key: string, val: any): Promise<void> => {
  inMemoryFallback.set(key, val);
  if (typeof indexedDB === 'undefined') return;
  try {
    await set(key, val);
  } catch {}
};
const safeDel = async (key: string): Promise<void> => {
  inMemoryFallback.delete(key);
  if (typeof indexedDB === 'undefined') return;
  try {
    await del(key);
  } catch {}
};

export const idbService = {
  async getLocalTracks(): Promise<Track[]> {
    try {
      const tracks = await get<Track[]>(STORAGE_KEYS.LOCAL_TRACKS);
      return tracks || [];
    } catch {
      return [];
    }
  },

  async saveLocalTracks(tracks: Track[]): Promise<void> {
    await set(STORAGE_KEYS.LOCAL_TRACKS, tracks);
  },

  /**
   * Retrieves guest liked song IDs (with fallback to legacy key if migrating)
   */
  async getLikedSongIds(): Promise<string[]> {
    try {
      const guestIds = await get<string[]>(STORAGE_KEYS.GUEST_LIKED_SONGS);
      if (guestIds && guestIds.length > 0) return guestIds;
      const legacyIds = await get<string[]>(STORAGE_KEYS.LEGACY_LIKED_SONGS);
      return legacyIds || [];
    } catch {
      return [];
    }
  },

  async saveLikedSongIds(ids: string[]): Promise<void> {
    await set(STORAGE_KEYS.GUEST_LIKED_SONGS, ids);
  },

  async getGuestLikedSongIds(): Promise<string[]> {
    return this.getLikedSongIds();
  },

  async saveGuestLikedSongIds(ids: string[]): Promise<void> {
    return this.saveLikedSongIds(ids);
  },

  async clearGuestLikedSongIds(): Promise<void> {
    await Promise.all([
      del(STORAGE_KEYS.GUEST_LIKED_SONGS),
      del(STORAGE_KEYS.GUEST_LIKED_TRACKS),
      del(STORAGE_KEYS.LEGACY_LIKED_SONGS),
    ]);
  },

  /**
   * Complete serialized Track entities for full offline resilience across reboots
   */
  async getLikedTracks(): Promise<Track[]> {
    try {
      const tracks = await get<Track[]>(STORAGE_KEYS.GUEST_LIKED_TRACKS);
      return tracks || [];
    } catch {
      return [];
    }
  },

  async saveLikedTracks(tracks: Track[]): Promise<void> {
    await set(STORAGE_KEYS.GUEST_LIKED_TRACKS, tracks);
  },

  async getGuestLikedTracks(): Promise<Track[]> {
    return this.getLikedTracks();
  },

  async saveGuestLikedTracks(tracks: Track[]): Promise<void> {
    return this.saveLikedTracks(tracks);
  },

  /**
   * Pending offline like mutations queued for sync when online
   */
  async getPendingLikeMutations(): Promise<PendingLikeMutation[]> {
    try {
      const pending = await get<PendingLikeMutation[]>(STORAGE_KEYS.PENDING_LIKE_MUTATIONS);
      return pending || [];
    } catch {
      return [];
    }
  },

  async addPendingLikeMutation(mutation: PendingLikeMutation): Promise<void> {
    try {
      const existing = await this.getPendingLikeMutations();
      // Remove any prior mutation for this trackId, then append latest
      const filtered = existing.filter((m) => m.trackId !== mutation.trackId);
      filtered.push(mutation);
      await set(STORAGE_KEYS.PENDING_LIKE_MUTATIONS, filtered);
    } catch (err) {
      console.warn('Failed to add pending like mutation to IDB:', err);
    }
  },

  async clearPendingLikeMutations(): Promise<void> {
    await del(STORAGE_KEYS.PENDING_LIKE_MUTATIONS);
  },

  /**
   * Download manifest storage
   */
  async getDownloadManifest(): Promise<any[]> {
    try {
      const manifest = await get<any[]>(STORAGE_KEYS.DOWNLOAD_MANIFEST);
      return manifest || [];
    } catch {
      return [];
    }
  },

  async saveDownloadManifest(manifest: any[]): Promise<void> {
    await set(STORAGE_KEYS.DOWNLOAD_MANIFEST, manifest);
  },

  /**
   * Retrieves guest playlists (with fallback to legacy key)
   */
  async getPlaylists(): Promise<Playlist[]> {
    try {
      const guestPlaylists = await get<Playlist[]>(STORAGE_KEYS.GUEST_PLAYLISTS);
      if (guestPlaylists && guestPlaylists.length > 0) return guestPlaylists;
      const legacyPlaylists = await get<Playlist[]>(STORAGE_KEYS.LEGACY_PLAYLISTS);
      return legacyPlaylists || [];
    } catch {
      return [];
    }
  },

  async savePlaylists(playlists: Playlist[]): Promise<void> {
    await set(STORAGE_KEYS.GUEST_PLAYLISTS, playlists);
  },

  async getGuestPlaylists(): Promise<Playlist[]> {
    return this.getPlaylists();
  },

  async saveGuestPlaylists(playlists: Playlist[]): Promise<void> {
    return this.savePlaylists(playlists);
  },

  async clearGuestPlaylists(): Promise<void> {
    await Promise.all([
      del(STORAGE_KEYS.GUEST_PLAYLISTS),
      del(STORAGE_KEYS.LEGACY_PLAYLISTS),
    ]);
  },

  /**
   * Checks if unauthenticated guest data exists that can be migrated
   */
  async hasGuestData(): Promise<boolean> {
    const [likes, playlists] = await Promise.all([
      this.getLikedSongIds(),
      this.getPlaylists(),
    ]);
    return (likes && likes.length > 0) || (playlists && playlists.length > 0);
  },

  async clearAllGuestData(): Promise<void> {
    await Promise.all([
      this.clearGuestLikedSongIds(),
      this.clearGuestPlaylists(),
    ]);
  },

  async getRecentHistory(): Promise<Track[]> {
    try {
      const tracks = await safeGet<Track[]>('aura_recent_tracks_v2');
      return (tracks || []).filter((t) => t && t.id && !t.id.startsWith('track-sample-'));
    } catch {
      return [];
    }
  },

  async saveRecentHistory(tracks: Track[]): Promise<void> {
    try {
      const clean = (tracks || [])
        .filter((t) => t && t.id && !t.id.startsWith('track-sample-'))
        .slice(0, 50);
      await safeSet('aura_recent_tracks_v2', clean);
    } catch (err) {
      console.warn('Failed to save recent history to IndexedDB:', err);
    }
  },

  async getListeningHistory(): Promise<ListeningSession[]> {
    try {
      const history = await get<ListeningSession[]>(STORAGE_KEYS.HISTORY);
      return history || [];
    } catch {
      return [];
    }
  },

  async logListeningSession(session: ListeningSession): Promise<void> {
    try {
      const history = (await get<ListeningSession[]>(STORAGE_KEYS.HISTORY)) || [];
      const updated = [session, ...history].slice(0, 500); // Keep last 500 sessions
      await set(STORAGE_KEYS.HISTORY, updated);
    } catch (err) {
      console.warn('Failed to log listening session to IndexedDB:', err);
    }
  },

  /**
   * Recommendation preference profile persistence
   */
  async getPreferenceProfile<T = any>(): Promise<T | null> {
    try {
      const profile = await safeGet<T>(STORAGE_KEYS.PREFERENCES);
      return profile || null;
    } catch {
      return null;
    }
  },

  async savePreferenceProfile(profile: any): Promise<void> {
    try {
      await safeSet(STORAGE_KEYS.PREFERENCES, profile);
    } catch (err) {
      console.warn('Failed to save preference profile to IndexedDB:', err);
    }
  },

  async getListeningEvents<T = any>(limit = 200): Promise<T[]> {
    try {
      const events = await safeGet<T[]>('aura_listening_events_v2');
      return (events || []).slice(0, limit);
    } catch {
      return [];
    }
  },

  async logListeningEvent(event: any): Promise<void> {
    try {
      const events = (await safeGet<any[]>('aura_listening_events_v2')) || [];
      const updated = [event, ...events].slice(0, 500);
      await safeSet('aura_listening_events_v2', updated);
    } catch (err) {
      console.warn('Failed to log listening event to IndexedDB:', err);
    }
  },

  async clearPersonalizationData(): Promise<void> {
    await Promise.all([
      safeDel(STORAGE_KEYS.PREFERENCES),
      safeDel(STORAGE_KEYS.HISTORY),
      safeDel('aura_listening_events_v2'),
    ]);
  },

  async clearListeningHistory(): Promise<void> {
    await this.clearPersonalizationData();
  },
};
