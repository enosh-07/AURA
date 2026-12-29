import { Track, Playlist, Artist, Album, AudioProfile, AuraDevice, PlaybackStatePayload } from '../types/audio';
import { trackIntelligenceService } from './trackIntelligence.service';

/**
 * API base URL — configure via VITE_API_BASE_URL environment variable.
 *
 * Development:  http://localhost:4000/api/v1  (default)
 * Production:   https://api.aura.example.com/api/v1
 * Mobile:       Must be an HTTPS endpoint (not localhost)
 *
 * Set VITE_API_BASE_URL in .env or platform-specific .env files.
 */
import { useBackendDiagnosticsStore } from '../stores/useBackendDiagnosticsStore';

export const getActiveApiBaseUrl = (): string => {
  return useBackendDiagnosticsStore.getState().apiUrl;
};

export const getActiveApiHost = (): string => {
  return getActiveApiBaseUrl().replace(/\/api\/v1\/?$/, '');
};

export const API_BASE_URL: string = getActiveApiBaseUrl();
export const API_HOST: string = getActiveApiHost();

interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttlMs: number;
}

export class ApiClient {
  private token: string | null = null;
  private isOnline = false;
  private cache = new Map<string, CacheEntry<any>>();
  private inFlight = new Map<string, Promise<any>>();
  private readonly MAX_CACHE_SIZE = 150;
  private cacheHits = 0;
  private cacheMisses = 0;
  private lastClearedAt: number | null = null;

  constructor() {
    if (typeof localStorage !== 'undefined') {
      this.token = localStorage.getItem('aura_auth_token');
    }
    // Initialize backend discovery on load
    if (typeof window !== 'undefined') {
      useBackendDiagnosticsStore.getState().initialize().catch(() => {});
    }
  }

  public getBaseUrl(): string {
    return useBackendDiagnosticsStore.getState().apiUrl || API_BASE_URL;
  }

  public getHost(): string {
    return this.getBaseUrl().replace(/\/api\/v1\/?$/, '');
  }

  public async fetchWithDiagnostics(endpoint: string, options: RequestInit = {}): Promise<Response> {
    const baseUrl = this.getBaseUrl();
    const url = `${baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
    const method = options.method || 'GET';
    const startTime = performance.now();

    try {
      const res = await fetch(url, options);
      const durationMs = Math.round(performance.now() - startTime);

      if (res.ok) {
        useBackendDiagnosticsStore.getState().recordSuccess(method, endpoint, durationMs, res.status);
      } else {
        useBackendDiagnosticsStore.getState().recordFailure(
          method,
          endpoint,
          durationMs,
          res.status,
          new Error(`HTTP ${res.status}`)
        );
      }
      return res;
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      useBackendDiagnosticsStore.getState().recordFailure(method, endpoint, durationMs, 0, err);
      throw err;
    }
  }

  // Cache helper with TTL expiration and bounded LRU eviction
  private getCached<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) {
      this.cacheMisses++;
      return null;
    }
    if (Date.now() - entry.timestamp > entry.ttlMs) {
      this.cache.delete(key);
      this.cacheMisses++;
      return null;
    }
    this.cacheHits++;
    return entry.data;
  }

  private setCache<T>(key: string, data: T, ttlMs: number): void {
    if (this.cache.size >= this.MAX_CACHE_SIZE) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    this.cache.set(key, { data, timestamp: Date.now(), ttlMs });
  }

  public clearCache(): { clearedCount: number; timestamp: number } {
    const count = this.cache.size;
    this.cache.clear();
    this.lastClearedAt = Date.now();
    return { clearedCount: count, timestamp: this.lastClearedAt };
  }

  public getCacheMetrics(): {
    entries: number;
    inFlight: number;
    maxCapacity: number;
    hits: number;
    misses: number;
    hitRatio: number;
    lastClearedAt: number | null;
  } {
    const total = this.cacheHits + this.cacheMisses;
    return {
      entries: this.cache.size,
      inFlight: this.inFlight.size,
      maxCapacity: this.MAX_CACHE_SIZE,
      hits: this.cacheHits,
      misses: this.cacheMisses,
      hitRatio: total > 0 ? Math.round((this.cacheHits / total) * 100) : 0,
      lastClearedAt: this.lastClearedAt,
    };
  }

  public async checkHealth(): Promise<boolean> {
    const ok = await useBackendDiagnosticsStore.getState().checkHealth();
    this.isOnline = ok;
    return ok;
  }

  public setToken(token: string | null) {
    this.token = token;
    if (typeof localStorage !== 'undefined') {
      if (token) {
        localStorage.setItem('aura_auth_token', token);
      } else {
        localStorage.removeItem('aura_auth_token');
      }
    }
  }

  public getToken(): string | null {
    return this.token;
  }

  public normalizeAudioUrl(url?: string, trackId?: string): string {
    if (!url) {
      if (trackId && (trackId.startsWith('saavn_') || trackId.startsWith('itunes_') || trackId.startsWith('audius_'))) {
        return `${this.getBaseUrl()}/tracks/online/${trackId}/stream`;
      }
      return '';
    }
    const trimmed = String(url).trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('blob:') || trimmed.startsWith('file:') || trimmed.startsWith('content:')) {
      return trimmed;
    }
    if (trimmed.length > 0 && trimmed !== 'undefined' && trimmed !== 'null') {
      const host = this.getHost();
      return `${host}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
    }
    if (trackId && (trackId.startsWith('saavn_') || trackId.startsWith('itunes_') || trackId.startsWith('audius_'))) {
      return `${this.getBaseUrl()}/tracks/online/${trackId}/stream`;
    }
    return '';
  }

  public getUserId(): string {
    try {
      const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('aura_active_user_id') : null;
      if (stored) return stored;
    } catch {}
    try {
      let guestDevId = typeof localStorage !== 'undefined' ? localStorage.getItem('aura_persistent_guest_id') : null;
      if (!guestDevId) {
        guestDevId = 'guest_dev_' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15));
        if (typeof localStorage !== 'undefined') localStorage.setItem('aura_persistent_guest_id', guestDevId);
      }
      return guestDevId;
    } catch {
      return 'guest-user-aura';
    }
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const baseUrl = this.getBaseUrl();
    const isHttps = baseUrl.startsWith('https://');
    const isLoopback = baseUrl.includes('127.0.0.1') || baseUrl.includes('localhost');

    // Security invariant: NEVER send cloud bearer JWT tokens over unencrypted HTTP LAN connections!
    // Cloud bearer tokens are strictly restricted to authenticated HTTPS backends.
    if (this.token && isHttps) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    // Attach cryptographic loopback token for local Android embedded backend
    if (isLoopback) {
      const loopbackToken = useBackendDiagnosticsStore.getState().loopbackToken;
      if (loopbackToken) {
        headers['X-Aura-Loopback-Token'] = loopbackToken;
      }
    }

    // Attach persistent user account ID for local SQLite dev.db scoping
    headers['X-Aura-User-Id'] = this.getUserId();

    return headers;
  }

  // Tracks
  public async getTracks(params?: { q?: string; genre?: string; mood?: string }): Promise<Track[]> {
    try {
      const query = new URLSearchParams();
      if (params?.q) query.set('q', params.q);
      if (params?.genre) query.set('genre', params.genre);
      if (params?.mood) query.set('mood', params.mood);

      const queryStr = query.toString() ? `?${query.toString()}` : '';
      const res = await this.fetchWithDiagnostics(`/tracks${queryStr}`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(3000),
      });

      if (!res.ok) throw new Error(`API request failed: HTTP ${res.status}`);
      const json = await res.json();

      if (json.success && Array.isArray(json.data)) {
        const host = this.getHost();
        return json.data.map((t: any) => ({
          ...t,
          audioUrl: this.normalizeAudioUrl(t.audioUrl, t.id),
          artwork: t.artworkUrl || t.artwork,
        }));
      }
      return [];
    } catch {
      return [];
    }
  }

  public async getLyrics(
    trackId: string,
    metadata?: { title?: string; artist?: string; album?: string; duration?: number }
  ): Promise<any> {
    try {
      const params = new URLSearchParams();
      if (metadata?.title) params.append('title', metadata.title);
      if (metadata?.artist) params.append('artist', metadata.artist);
      if (metadata?.album) params.append('album', metadata.album);
      if (metadata?.duration) params.append('duration', String(metadata.duration));

      const queryStr = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`${this.getBaseUrl()}/tracks/${trackId}/lyrics${queryStr}`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) throw new Error('Lyrics fetch failed');
      const json = await res.json();
      return json.data;
    } catch {
      return null;
    }
  }

  /**
   * Requests a secure signed media URL and token for authorized playback
   */
  public async getStreamToken(
    trackId: string,
    tier: string = 'HI_RES_LOSSLESS'
  ): Promise<{ token: string; expiresAt: number; streamUrl: string } | null> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/tracks/${trackId}/stream-token?tier=${tier}`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    } catch {
      return null;
    }
  }

  /**
   * Retrieves the comprehensive Audio Intelligence Profile for a track
   * (BPM, Camelot Key, Integrated LUFS, Dynamic Range, Spectral features, Fingerprint)
   */
  public async getAudioProfile(trackId: string): Promise<AudioProfile | null> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/tracks/${trackId}/audio-profile`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    } catch {
      return null;
    }
  }

  /**
   * Triggers the Audio Intelligence Pipeline on-demand for a track
   */
  public async analyzeTrack(trackId: string): Promise<AudioProfile | null> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/tracks/${trackId}/analyze`, {
        method: 'POST',
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    } catch {
      return null;
    }
  }

  // Playlists
  public async getPlaylists(): Promise<Playlist[]> {
    try {
      const res = await this.fetchWithDiagnostics('/playlists', {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) throw new Error(`Playlists fetch failed: HTTP ${res.status}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        return json.data.map((p: any) => ({
          id: p.id,
          title: p.title,
          description: p.description || '',
          coverUrl: p.coverUrl,
          trackIds: p.tracks?.map((t: any) => t.id) || [],
          createdAt: p.createdAt,
          isCustom: !p.isPublic,
        }));
      }
      return [];
    } catch {
      return [];
    }
  }

  public async createPlaylist(data: {
    title: string;
    description?: string;
    trackIds?: string[];
    coverUrl?: string;
    tracks?: any[];
  }): Promise<any> {
    try {
      const res = await this.fetchWithDiagnostics('/playlists', {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(data),
      });
      if (res.ok) {
        const json = await res.json();
        return json.data;
      }
    } catch {
      // Handled via diagnostics store
    }
    return null;
  }

  public async inspectExternalPlaylist(url: string, platform?: string): Promise<any> {
    try {
      const res = await this.fetchWithDiagnostics('/playlists/import/inspect', {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ url, platform }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok || json) {
        return json;
      }
    } catch (err) {
      console.warn('[ApiClient] inspectExternalPlaylist failed:', err);
    }
    return null;
  }

  public async updatePlaylist(id: string, data: { title?: string; description?: string; isPublic?: boolean }): Promise<any> {
    try {
      const res = await this.fetchWithDiagnostics(`/playlists/${id}`, {
        method: 'PUT',
        headers: this.getHeaders(),
        body: JSON.stringify(data),
      });
      if (res.ok) {
        const json = await res.json();
        return json.data;
      }
    } catch {
      // Handled via diagnostics store
    }
    return null;
  }

  public async deletePlaylist(id: string): Promise<boolean> {
    try {
      const res = await this.fetchWithDiagnostics(`/playlists/${id}`, {
        method: 'DELETE',
        headers: this.getHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  public async addTrackToPlaylist(playlistId: string, trackId: string, trackMeta?: any): Promise<boolean> {
    try {
      const res = await this.fetchWithDiagnostics(`/playlists/${playlistId}/tracks`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ trackId, ...trackMeta }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  public async removeTrackFromPlaylist(playlistId: string, trackId: string): Promise<boolean> {
    try {
      const res = await this.fetchWithDiagnostics(`/playlists/${playlistId}/tracks/${trackId}`, {
        method: 'DELETE',
        headers: this.getHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  // Liked Tracks
  public async getLikedTrackIds(): Promise<string[]> {
    try {
      const res = await this.fetchWithDiagnostics('/tracks/me/likes', {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return [];
      const json = await res.json();
      return json.success && Array.isArray(json.data) ? json.data : [];
    } catch {
      return [];
    }
  }

  public async getLikedTracks(): Promise<Track[]> {
    try {
      const res = await this.fetchWithDiagnostics('/tracks/me/liked-tracks', {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return [];
      const json = await res.json();
      return json.success && Array.isArray(json.data) ? json.data : [];
    } catch {
      return [];
    }
  }

  public async toggleLike(trackId: string, like: boolean, trackMeta?: any): Promise<boolean> {
    try {
      const res = await this.fetchWithDiagnostics(`/tracks/${trackId}/like`, {
        method: like ? 'POST' : 'DELETE',
        headers: this.getHeaders(),
        body: like && trackMeta ? JSON.stringify(trackMeta) : undefined,
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  // --- Bulletproof SQLite Downloads Manifest ---
  public async getDownloads(): Promise<any[]> {
    try {
      const res = await this.fetchWithDiagnostics('/downloads', {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return [];
      const json = await res.json();
      return json.success && Array.isArray(json.data) ? json.data : [];
    } catch {
      return [];
    }
  }

  public async saveDownloadRecord(record: any): Promise<boolean> {
    try {
      const res = await this.fetchWithDiagnostics('/downloads', {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(record),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  public async deleteDownloadRecord(trackId: string): Promise<boolean> {
    try {
      const res = await this.fetchWithDiagnostics(`/downloads/${encodeURIComponent(trackId)}`, {
        method: 'DELETE',
        headers: this.getHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  public async migrateGuestData(fromUserId: string, toUserId: string): Promise<boolean> {
    try {
      const res = await this.fetchWithDiagnostics('/users/migrate-guest', {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ fromUserId, toUserId }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  // Analytics
  public async logPlayback(
    trackId: string,
    durationListened: number,
    completed = false,
    trackMeta?: Partial<Track>
  ): Promise<void> {
    try {
      await fetch(`${this.getBaseUrl()}/analytics/listen`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({
          trackId,
          durationListened,
          completed,
          title: trackMeta?.title,
          artist: trackMeta?.artist,
          album: trackMeta?.album,
          duration: trackMeta?.duration,
          genre: trackMeta?.genre,
          artwork: trackMeta?.artwork,
          audioUrl: trackMeta?.audioUrl,
          isLossless: trackMeta?.isLossless,
        }),
        signal: AbortSignal.timeout(2000),
      });
    } catch {
      // Ignore
    }
  }

  public async getInsights(): Promise<any> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/analytics/insights`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) throw new Error('Insights fetch failed');
      const json = await res.json();
      return json.data;
    } catch {
      return null;
    }
  }

  // AI Curation
  public async curateAI(prompt: string, currentTrackId?: string, userMood?: string): Promise<any> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/ai/curate`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ prompt, currentTrackId, userMood }),
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const json = await res.json();
        return json.data;
      }
    } catch {
      // Handled by client-side fallback
    }
    return null;
  }

  // Auth & Identity
  public async login(email: string, password: string): Promise<{ user: any; accessToken: string }> {
    const res = await fetch(`${this.getBaseUrl()}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error?.message || 'Login failed');
    }
    this.setToken(json.data.accessToken);
    return json.data;
  }

  public async register(name: string, email: string, password: string): Promise<{ user: any; accessToken: string }> {
    const res = await fetch(`${this.getBaseUrl()}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error?.message || 'Registration failed');
    }
    this.setToken(json.data.accessToken);
    return json.data;
  }

  public async googleLogin(payload: {
    credential?: string;
    idToken?: string;
    accessToken?: string;
    googleId?: string;
    email?: string;
    name?: string;
    avatarUrl?: string;
  }): Promise<{ user: any; accessToken: string }> {
    const res = await fetch(`${this.getBaseUrl()}/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error?.message || 'Google authentication failed');
    }
    this.setToken(json.data.accessToken);
    return json.data;
  }

  public async getOAuthSession(): Promise<{ hash?: string; query?: string } | null> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/auth/oauth-session`, {
        signal: AbortSignal.timeout(2000),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    } catch {
      return null;
    }
  }

  public async getActiveDesktopSession(): Promise<any> {
    const urls = [
      `${this.getBaseUrl()}/auth/active-desktop-session`,
      'http://localhost:4000/api/v1/auth/active-desktop-session',
      'http://127.0.0.1:4000/api/v1/auth/active-desktop-session',
    ];

    for (const url of urls) {
      try {
        const res = await fetch(url, {
          signal: AbortSignal.timeout(2000),
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            if (json.data.accessToken) {
              this.setToken(json.data.accessToken);
            }
            return json.data;
          }
        }
      } catch {
        // Continue to next candidate URL
      }
    }
    return null;
  }

  public async getMe(): Promise<any> {
    if (!this.token) return null;
    try {
      const res = await fetch(`${this.getBaseUrl()}/auth/me`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) {
        if (res.status === 401) {
          this.setToken(null);
        }
        return null;
      }
      const json = await res.json();
      return json.data;
    } catch {
      return null;
    }
  }

  public async updatePreferences(preferences: Record<string, any>): Promise<any> {
    if (!this.token) return null;
    try {
      const res = await fetch(`${this.getBaseUrl()}/auth/preferences`, {
        method: 'PUT',
        headers: this.getHeaders(),
        body: JSON.stringify(preferences),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.data;
    } catch {
      return null;
    }
  }

  // EQ Presets
  public async getEQPresets(): Promise<{ system: any[]; user: any[] }> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/settings/eq-presets`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) return { system: [], user: [] };
      const json = await res.json();
      return json.data || { system: [], user: [] };
    } catch {
      return { system: [], user: [] };
    }
  }

  public async saveEQPreset(preset: {
    name: string;
    bands: number[];
    bassBoost?: number;
    treble?: number;
    stereoPan?: number;
    reverbLevel?: number;
  }): Promise<any> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/settings/eq-presets`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(preset),
      });
      if (res.ok) {
        const json = await res.json();
        return json.data;
      }
    } catch {
      // Ignore
    }
    return null;
  }

  public async deleteEQPreset(id: string): Promise<boolean> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/settings/eq-presets/${id}`, {
        method: 'DELETE',
        headers: this.getHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  public getAudioPresets = this.getEQPresets.bind(this);
  public saveAudioPreset = this.saveEQPreset.bind(this);
  public deleteAudioPreset = this.deleteEQPreset.bind(this);

  // Social Rooms
  public async getRooms(): Promise<any[]> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/rooms`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) return [];
      const json = await res.json();
      return json.success && Array.isArray(json.data) ? json.data : [];
    } catch {
      return [];
    }
  }

  public async getRoom(roomId: string): Promise<any> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/rooms/${roomId}`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    } catch {
      return null;
    }
  }

  public async createRoom(name: string, isPrivate = false): Promise<any> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/rooms`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ name, isPrivate }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    } catch {
      return null;
    }
  }

  // Unified Search
  public async searchAll(query: string): Promise<any> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/tracks/search/all?q=${encodeURIComponent(query)}`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.data;
    } catch {
      return null;
    }
  }

  // Audio Upload
  public async uploadTrack(
    file: File,
    metadata: { title: string; artist: string; duration: number; genre?: string }
  ): Promise<Track | null> {
    try {
      const formData = new FormData();
      formData.append('audio', file);
      formData.append('title', metadata.title);
      formData.append('artist', metadata.artist);
      formData.append('duration', String(Math.round(metadata.duration)));
      if (metadata.genre) formData.append('genre', metadata.genre);

      const headers: Record<string, string> = {};
      const baseUrl = this.getBaseUrl();
      const isHttps = baseUrl.startsWith('https://');
      const isLoopback = baseUrl.includes('127.0.0.1') || baseUrl.includes('localhost');

      if (this.token && isHttps) {
        headers['Authorization'] = `Bearer ${this.token}`;
      }
      if (isLoopback) {
        const loopbackToken = useBackendDiagnosticsStore.getState().loopbackToken;
        if (loopbackToken) {
          headers['X-Aura-Loopback-Token'] = loopbackToken;
        }
      }

      const res = await fetch(`${this.getBaseUrl()}/tracks/upload`, {
        method: 'POST',
        headers,
        body: formData,
      });

      if (!res.ok) throw new Error('Upload failed');
      const json = await res.json();
      if (json.success && json.data) {
        const t = json.data;
        return {
          ...t,
          audioUrl: this.normalizeAudioUrl(t.audioUrl, t.id),
          artwork: t.artworkUrl || t.artwork,
        };
      }
      return null;
    } catch (err) {
      console.error('Track upload error:', err);
      return null;
    }
  }

  public async getDailyMixes(regenerate = false): Promise<any[]> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/recommendations/daily?regenerate=${regenerate}`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return [];
      const json = await res.json();
      return json.success ? json.data : [];
    } catch {
      return [];
    }
  }

  public async getDiscoverMix(): Promise<Track[]> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/recommendations/discover`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return [];
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        return json.data.map((t: any) => ({
          ...t,
          audioUrl: this.normalizeAudioUrl(t.audioUrl, t.id),
          artwork: t.artworkUrl || t.artwork,
        }));
      }
      return [];
    } catch {
      return [];
    }
  }

  public async getSimilarTracks(trackId: string, limit = 6, fallbackTrack?: Track | null): Promise<Track[]> {
    // 1. Primary: Query Embedded Android Server / Local Backend
    try {
      const res = await fetch(`${this.getBaseUrl()}/recommendations/similar/${encodeURIComponent(trackId)}?limit=${limit}`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
          const tracks = json.data.map((t: any) => ({
            ...t,
            audioUrl: this.normalizeAudioUrl(t.audioUrl, t.id),
            artwork: t.artworkUrl || t.artwork,
          }));
          return tracks.filter((t: Track) => t.id !== trackId).slice(0, limit);
        }
      }
    } catch {
      // Backend request timeout or offline
    }

    // 2. Intelligent Content-Based Online Fallback (JioSaavn / iTunes by Artist & Context)
    try {
      let activeTrack = fallbackTrack;
      if (!activeTrack && typeof window !== 'undefined' && (window as any).useAudioStore) {
        activeTrack = (window as any).useAudioStore.getState()?.currentTrack;
      }
      const artist = activeTrack?.artist;
      if (artist && artist !== 'Unknown Artist' && artist !== 'Unknown') {
        const onlineMatches = await this.searchOnline(artist);
        const filtered = onlineMatches.filter(
          (t) => t.id !== trackId && t.title?.trim().toLowerCase() !== activeTrack?.title?.trim().toLowerCase()
        );
        if (filtered.length > 0) {
          return filtered.slice(0, limit);
        }
      }
    } catch (searchErr) {
      console.warn('[ApiClient] Online recommendation search fallback error:', searchErr);
    }

    // 3. Fallback: High-Quality Trending Tracks
    try {
      const trending = await this.getOnlineTrending('All', limit + 2);
      return trending.filter((t) => t.id !== trackId).slice(0, limit);
    } catch {
      return [];
    }
  }

  public async getTransitionMetadata(trackId: string): Promise<any> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/recommendations/transition/${trackId}`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(2000),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    } catch {
      return null;
    }
  }

  // AI DJ & Playlist Generation
  public async createDJSession(prompt?: string): Promise<string | null> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/ai/dj/session`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ prompt }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data.sessionId : null;
    } catch {
      return null;
    }
  }

  public async getDJNextTrack(sessionId: string, currentTrackId?: string): Promise<Track | null> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/ai/dj/next`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ sessionId, currentTrackId }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      if (json.success && json.data) {
        const t = json.data;
        return {
          ...t,
          audioUrl: this.normalizeAudioUrl(t.audioUrl, t.id),
          artwork: t.artworkUrl || t.artwork,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  public async generateAIPlaylist(prompt: string, maxTracks = 6, createPlaylist = true): Promise<any> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/ai/playlists/generate`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ prompt, maxTracks, createPlaylist }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    } catch {
      return null;
    }
  }

  // Online Multi-Language Streaming & Catalog (Cached & Single-Flight Deduplicated)
  public async getOnlineTrending(languageOrGenre = 'All', limit = 30): Promise<Track[]> {
    const cacheKey = `trending_${languageOrGenre.toLowerCase()}_${limit}`;
    const cached = this.getCached<Track[]>(cacheKey);
    if (cached) return cached;

    const isTestEnv = typeof process !== 'undefined' && (process.env?.NODE_ENV === 'test' || !!process.env?.VITEST);
    const swrKey = `aura_swr_${cacheKey}`;
    if (!isTestEnv && typeof localStorage !== 'undefined') {
      try {
        const rawSwr = localStorage.getItem(swrKey);
        if (rawSwr) {
          const parsed = JSON.parse(rawSwr);
          if (parsed && Array.isArray(parsed.data) && parsed.data.length > 0 && Date.now() - (parsed.ts || 0) < 30 * 60 * 1000) {
            this.setCache(cacheKey, parsed.data, 15 * 60 * 1000);
            // Quietly refresh cache in background without blocking initial UI frame
            this.fetchOnlineTrendingFresh(languageOrGenre, limit, cacheKey, swrKey).catch(() => {});
            return parsed.data;
          }
        }
      } catch {}
    }

    if (this.inFlight.has(cacheKey)) {
      return this.inFlight.get(cacheKey)!;
    }

    const reqPromise = this.fetchOnlineTrendingFresh(languageOrGenre, limit, cacheKey, isTestEnv ? null : swrKey);
    this.inFlight.set(cacheKey, reqPromise);
    return reqPromise;
  }

  private async fetchOnlineTrendingFresh(
    languageOrGenre: string,
    limit: number,
    cacheKey: string,
    swrKey: string | null
  ): Promise<Track[]> {
    try {
      const url = `${this.getBaseUrl()}/tracks/online/trending?limit=${limit}&language=${encodeURIComponent(
        languageOrGenre
      )}`;
      const res = await fetch(url, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return [];
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        const mapped = json.data.map((t: any) => ({
          ...t,
          audioUrl: this.normalizeAudioUrl(t.audioUrl, t.id),
          artwork: t.artworkUrl || t.artwork,
        }));
        if (mapped.length > 0) {
          this.setCache(cacheKey, mapped, 15 * 60 * 1000); // 15 mins cache
          if (swrKey && typeof localStorage !== 'undefined') {
            try {
              localStorage.setItem(swrKey, JSON.stringify({ ts: Date.now(), data: mapped }));
            } catch {}
          }
        }
        return mapped;
      }
      return [];
    } catch {
      return [];
    } finally {
      this.inFlight.delete(cacheKey);
    }
  }

  public extractCoreTrackKey(title: string, artist: string): string {
    const cleanTitle = (title || '')
      .replace(/\(\s*from\s*["'][^"']*["']\s*\)/gi, '')
      .replace(/\[\s*from\s*["'][^"']*["']\s*\]/gi, '')
      .replace(/-\s*(tamil|telugu|hindi|malayalam|kannada|single)\b/gi, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const primaryArtist = trackIntelligenceService.extractArtists(artist || '').primary || artist || '';
    const cleanArt = primaryArtist.toLowerCase().replace(/[^a-z0-9]/g, '');
    return `${cleanTitle}_${cleanArt}`;
  }

  public async getSearchSuggestions(
    query: string,
    signal?: AbortSignal
  ): Promise<{ queries: string[]; songs: Track[]; albums: Album[]; artists: Artist[] }> {
    const cleanQ = (query || '').trim();
    if (!cleanQ) return { queries: [], songs: [], albums: [], artists: [] };

    const cacheKey = `suggest_${cleanQ.toLowerCase()}`;
    const cached = this.getCached<{ queries: string[]; songs: Track[]; albums: Album[]; artists: Artist[] }>(cacheKey);
    if (cached) return cached;

    const decodeEntities = (s: string) =>
      (s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      if (signal) {
        signal.addEventListener('abort', () => controller.abort(), { once: true });
      }
      const res = await fetch(`${this.getBaseUrl()}/tracks/online/suggest?q=${encodeURIComponent(cleanQ)}`, {
        headers: this.getHeaders(),
        signal: controller.signal,
      }).finally(() => clearTimeout(timeoutId));

      if (res.ok) {
        const json = await res.json();
        const data = json?.data;
        if (data && ((data.queries?.length || 0) > 0 || (data.songs?.length || 0) > 0 || (data.albums?.length || 0) > 0 || (data.artists?.length || 0) > 0)) {
          const formatted = {
            queries: Array.isArray(data.queries) ? data.queries : [],
            songs: (Array.isArray(data.songs) ? data.songs : []).map((t: any) => ({
              ...t,
              audioUrl: this.normalizeAudioUrl(t.audioUrl, t.id),
            })),
            albums: Array.isArray(data.albums) ? data.albums : [],
            artists: Array.isArray(data.artists) ? data.artists : [],
          };
          this.setCache(cacheKey, formatted, 3 * 60 * 1000);
          return formatted;
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return { queries: [], songs: [], albums: [], artists: [] };
    }

    const isTestEnv = typeof process !== 'undefined' && (process.env?.NODE_ENV === 'test' || !!process.env?.VITEST);
    if (isTestEnv) return { queries: [], songs: [], albums: [], artists: [] };

    try {
      const acUrl = `https://www.jiosaavn.com/api.php?__call=autocomplete.get&_format=json&_marker=0&cc=in&includeMetaTags=1&query=${encodeURIComponent(cleanQ)}`;
      const res = await fetch(acUrl, { signal: signal || AbortSignal.timeout(3000) });
      if (!res.ok) return { queries: [], songs: [], albums: [], artists: [] };
      const json = await res.json();
      const seenQueries = new Set<string>();
      const queries: string[] = [];

      for (const item of json?.topquery?.data || []) {
        const t = decodeEntities(item?.title || '');
        if (t && !seenQueries.has(t.toLowerCase())) {
          seenQueries.add(t.toLowerCase());
          queries.push(t);
        }
      }

      const songs: Track[] = (json?.songs?.data || []).slice(0, 6).map((item: any) => {
        const sId = `saavn_${item.id}`;
        const title = decodeEntities(item.title || '');
        const more = item.more_info || {};
        const rawArtist = decodeEntities(more.primary_artists || more.singers || '');
        const fallbackArtist = decodeEntities(item.description || '').split('·').pop()?.trim() || 'Artist';
        const artist = rawArtist || fallbackArtist;
        if (title && !seenQueries.has(title.toLowerCase())) {
          seenQueries.add(title.toLowerCase());
          queries.push(title);
        }
        return {
          id: sId,
          title,
          artist,
          album: decodeEntities(more.album || 'Single'),
          artwork: (item.image || '').replace(/150x150|50x50/, '500x500'),
          audioUrl: this.normalizeAudioUrl(`${this.getBaseUrl()}/tracks/online/${sId}/stream`, sId),
          duration: 210,
          isOnline: true,
        } as Track;
      });

      const albums: Album[] = (json?.albums?.data || []).slice(0, 5).map((item: any) => {
        const title = decodeEntities(item.title || '');
        if (title && !seenQueries.has(title.toLowerCase())) {
          seenQueries.add(title.toLowerCase());
          queries.push(title);
        }
        return {
          id: `saavn_album_${item.id}`,
          title,
          artist: decodeEntities(item.music || 'Soundtrack'),
          artwork: (item.image || '').replace(/150x150|50x50/, '500x500'),
          year: item.year ? parseInt(item.year, 10) : 2025,
          genre: decodeEntities(item.language || 'Soundtrack'),
          trackIds: [],
        } as Album;
      });

      const artists: Artist[] = (json?.artists?.data || [])
        .filter((item: any) => item?.id && item?.title && !/,|\s&\s|\b(?:feat\.?|ft\.?)\b/i.test(item.title))
        .slice(0, 4)
        .map((item: any) => {
          const name = trackIntelligenceService.resolveArtistAlias(decodeEntities(item.title));
          if (name && !seenQueries.has(name.toLowerCase())) {
            seenQueries.add(name.toLowerCase());
            queries.push(name);
          }
          return {
            id: `artist_${item.id}__${encodeURIComponent(name)}`,
            name,
            avatar: (item.image || '').replace(/150x150|50x50/, '500x500'),
            verified: trackIntelligenceService.isVerifiedArtist(name),
            trackIds: [],
          } as Artist;
        });

      const result = { queries, songs, albums, artists };
      this.setCache(cacheKey, result, 3 * 60 * 1000);
      return result;
    } catch {
      return { queries: [], songs: [], albums: [], artists: [] };
    }
  }

  public async searchOnlineCatalog(
    query: string,
    language?: string,
    limit = 20,
    signal?: AbortSignal
  ): Promise<{ tracks: Track[]; artists: Artist[]; albums: Album[] }> {
    const cleanQ = query.trim().toLowerCase();
    if (!cleanQ) return { tracks: [], artists: [], albums: [] };

    const cacheKey = `search_${cleanQ}_${language || 'all'}_${limit}`;
    const cached = this.getCached<{ tracks: Track[]; artists: Artist[]; albums: Album[] }>(cacheKey);
    if (cached) return cached;

    if (this.inFlight.has(cacheKey)) {
      return this.inFlight.get(cacheKey)!;
    }

    const reqPromise = (async () => {
      try {
        const url = `${this.getBaseUrl()}/tracks/online/search?q=${encodeURIComponent(query)}&limit=${limit}${
          language && language !== 'All' ? `&language=${encodeURIComponent(language)}` : ''
        }`;

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);
        if (signal) {
          signal.addEventListener('abort', () => controller.abort(), { once: true });
        }

        const res = await fetch(url, {
          headers: this.getHeaders(),
          signal: controller.signal,
        }).finally(() => clearTimeout(timeoutId));

        let bundle = { tracks: [] as any[], artists: [] as any[], albums: [] as any[] };
        if (res.ok) {
          const json = await res.json();
          bundle = json.bundle || { tracks: json.data || [], artists: [], albums: [] };
        }

        let tracks: Track[] = (bundle.tracks || []).map((t: any) => ({
          ...t,
          audioUrl: this.normalizeAudioUrl(t.audioUrl, t.id),
          artwork: t.artworkUrl || t.artwork,
        }));

        const cleanQNorm = cleanQ.replace(/[^a-z0-9]/g, '');
        const canonicalName = trackIntelligenceService.resolveArtistAlias(cleanQ);
        const canonicalNorm = canonicalName.toLowerCase().replace(/[^a-z0-9]/g, '');

        let rawArtists: Artist[] = (bundle.artists || [])
          .filter((a: any) => {
            const nm = String(a?.name || '').trim();
            if (!nm) return false;
            // Reject compound collaboration entities ("Artist A Feat. Artist B", "A & B", "A, B")
            if (/,|\s&\s|\s\/\s|\||\b(?:feat\.?|ft\.?|featuring|with|vs\.?)\b/i.test(nm)) {
              return false;
            }
            return !!a.verified || trackIntelligenceService.isVerifiedArtist(nm);
          })
          .map((a: any) => {
            const canonical = trackIntelligenceService.resolveArtistAlias(a.name);
            return {
              id: a.id,
              name: canonical,
              avatar: a.avatar,
              genre: a.genre,
              monthlyListeners: a.monthlyListeners,
              verified: true,
              trackIds: [],
            };
          })
          .sort((a, b) => {
            const aNorm = a.name.toLowerCase().replace(/[^a-z0-9]/g, '');
            const bNorm = b.name.toLowerCase().replace(/[^a-z0-9]/g, '');
            const aExact = (aNorm === canonicalNorm || aNorm === cleanQNorm) ? 1000 : 0;
            const bExact = (bNorm === canonicalNorm || bNorm === cleanQNorm) ? 1000 : 0;
            const aNumeric = (a.id && /_\d{3,}__/.test(a.id)) ? 2000 : 0;
            const bNumeric = (b.id && /_\d{3,}__/.test(b.id)) ? 2000 : 0;
            const aFans = (a.monthlyListeners && a.monthlyListeners > 0) ? 500 : 0;
            const bFans = (b.monthlyListeners && b.monthlyListeners > 0) ? 500 : 0;
            const aTotal = aExact + aNumeric + aFans + ((aNorm.startsWith(canonicalNorm) || aNorm.startsWith(cleanQNorm)) ? 200 : 0);
            const bTotal = bExact + bNumeric + bFans + ((bNorm.startsWith(canonicalNorm) || bNorm.startsWith(cleanQNorm)) ? 200 : 0);
            if (aTotal !== bTotal) return bTotal - aTotal;
            return 0;
          });

        // Deduplicate strictly to one canonical verified solo profile per artist
        const seenArtistNorms = new Set<string>();
        let artists: Artist[] = [];
        for (const art of rawArtists) {
          const primary = trackIntelligenceService.extractArtists(art.name).primary;
          const aNorm = primary.toLowerCase().replace(/[^a-z0-9]/g, '');
          const aCanonNorm = trackIntelligenceService.resolveArtistAlias(primary).toLowerCase().replace(/[^a-z0-9]/g, '');
          if (!aCanonNorm || seenArtistNorms.has(aNorm) || seenArtistNorms.has(aCanonNorm)) continue;
          seenArtistNorms.add(aNorm);
          seenArtistNorms.add(aCanonNorm);
          artists.push(art);
        }

        let albums: Album[] = (bundle.albums || []).map((alb: any) => ({
          id: alb.id,
          title: alb.title,
          artist: alb.artist,
          artistId: alb.artistId,
          artwork: alb.artwork,
          year: alb.year,
          genre: alb.genre,
          trackCount: alb.trackCount,
          trackIds: [],
        }));

        // If local backend returned zero tracks, execute multi-provider cloud fallback (in non-test environments)
        const isTestEnv = typeof process !== 'undefined' && (process.env?.NODE_ENV === 'test' || !!process.env?.VITEST);
        if (tracks.length === 0 && !isTestEnv) {
          const directFallback = await this.searchDirectProvidersFallback(query, limit, signal);
          if (directFallback.tracks.length > 0) {
            tracks = directFallback.tracks;
            artists = directFallback.artists;
            albums = directFallback.albums;
          }
        }

        const result = { tracks, artists, albums };
        if (tracks.length > 0 || artists.length > 0 || albums.length > 0) {
          this.setCache(cacheKey, result, 10 * 60 * 1000); // 10 mins cache
        }
        return result;
      } catch (err: any) {
        const isTestEnv = typeof process !== 'undefined' && (process.env?.NODE_ENV === 'test' || !!process.env?.VITEST);
        if (err.name === 'AbortError' || isTestEnv) {
          return { tracks: [], artists: [], albums: [] };
        }
        console.warn('[ApiClient] Embedded search failed, falling back to direct public providers:', err);
        const directFallback = await this.searchDirectProvidersFallback(query, limit, signal);
        return directFallback;
      } finally {
        this.inFlight.delete(cacheKey);
      }
    })();

    this.inFlight.set(cacheKey, reqPromise);
    return reqPromise;
  }

  private async searchDirectProvidersFallback(
    query: string,
    limit = 20,
    signal?: AbortSignal
  ): Promise<{ tracks: Track[]; artists: Artist[]; albums: Album[] }> {
    const fallbackTracks: Track[] = [];
    const seenTrackKeys = new Set<string>();
    const canonicalArtist = trackIntelligenceService.resolveArtistAlias(query);
    const effectiveQuery = canonicalArtist || query;

    // 0. Query JioSaavn Artist API to resolve verified official artist profile & canonical albums
    let resolvedOfficialArtist: Artist | null = null;
    const officialAlbums: Album[] = [];
    try {
      const artistUrl = `https://www.jiosaavn.com/api.php?__call=search.getArtistResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=5&p=1&q=${encodeURIComponent(effectiveQuery)}`;
      const artRes = await fetch(artistUrl, { signal: signal || AbortSignal.timeout(5000) });
      if (artRes.ok) {
        const artJson = await artRes.json();
        const results = artJson.results || [];
        for (const item of results) {
          const candImg = item.image || '';
          if (candImg.includes('artist-default-')) continue;
          const aName = (item.name || '').replace(/&amp;/g, '&');
          const aId = item.id || '';
          if (aId && (item.entity === 1 || trackIntelligenceService.isVerifiedArtist(aName) || (item.ctr && item.ctr > 30))) {
            const rawAvatar = candImg.replace(/150x150|50x50/, '500x500');
            resolvedOfficialArtist = {
              id: `artist_${aId}__${encodeURIComponent(aName)}`,
              name: aName,
              avatar: rawAvatar,
              genre: 'Composer & Music Director',
              verified: true,
              monthlyListeners: item.ctr ? item.ctr * 1500 : undefined,
              trackIds: [],
            };
            break;
          }
        }
      }
    } catch (artErr) {
      console.warn('[ApiClient] Direct artist resolution failed:', artErr);
    }

    // 0b. If official artist resolved, fetch their top albums
    if (resolvedOfficialArtist) {
      try {
        const albSearchUrl = `https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=15&p=1&q=${encodeURIComponent(resolvedOfficialArtist.name)}`;
        const albRes = await fetch(albSearchUrl, { signal: signal || AbortSignal.timeout(5000) });
        if (albRes.ok) {
          const albJson = await albRes.json();
          const results = albJson.results || [];
          for (const alb of results) {
            const aTitle = (alb.title || alb.name || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'");
            const aId = alb.id || '';
            if (aTitle && aId) {
              officialAlbums.push({
                id: `saavn_album_${aId}`,
                title: aTitle,
                artist: resolvedOfficialArtist.name,
                artistId: resolvedOfficialArtist.id,
                artwork: alb.image ? alb.image.replace(/150x150|50x50/, '500x500') : '',
                year: alb.year ? parseInt(alb.year, 10) : 2024,
                genre: alb.language || 'Soundtrack',
                trackCount: alb.more_info?.song_pids ? alb.more_info.song_pids.split(',').length : 6,
                trackIds: [],
              });
            }
          }
        }
      } catch (albErr) {
        console.warn('[ApiClient] Direct artist albums fetch failed:', albErr);
      }
    }

    // 0c. Direct JioSaavn album search to ensure film/soundtrack queries return official albums (with full track counts)
    try {
      const albSearchUrl = `https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=10&p=1&q=${encodeURIComponent(effectiveQuery)}`;
      const albRes = await fetch(albSearchUrl, { signal: signal || AbortSignal.timeout(5000) });
      if (albRes.ok) {
        const albJson = await albRes.json();
        const results = albJson.results || [];
        for (const alb of results) {
          const aTitle = (alb.title || alb.name || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'");
          const aId = alb.id || '';
          if (aTitle && aId) {
            let tCount = 6;
            if (alb.more_info?.song_pids) {
              tCount = alb.more_info.song_pids.split(',').length;
            } else if (alb.more_info?.song_count) {
              tCount = parseInt(alb.more_info.song_count, 10) || 6;
            }
            officialAlbums.push({
              id: `saavn_album_${aId}`,
              title: aTitle,
              artist: (alb.subtitle || alb.primary_artists || 'Soundtrack').replace(/&amp;/g, '&'),
              artistId: `artist_${encodeURIComponent(alb.subtitle || 'Soundtrack')}`,
              artwork: alb.image ? alb.image.replace(/150x150|50x50/, '500x500') : '',
              year: alb.year ? parseInt(alb.year, 10) : 2024,
              genre: alb.language || 'Soundtrack',
              trackCount: tCount,
              trackIds: [],
            });
          }
        }
      }
    } catch (albErr) {
      console.warn('[ApiClient] Direct album search failed:', albErr);
    }

    // 1. Query JioSaavn Public API (page 1 & page 2 so newly dropped singles/OSTs past #40 aren't missed)
    try {
      const saavnP1Url = `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=40&p=1&q=${encodeURIComponent(effectiveQuery)}`;
      const res = await fetch(saavnP1Url, { signal: signal || AbortSignal.timeout(5000) });
      if (res.ok) {
        const data = await res.json();
        const combinedResults: any[] = [...(data.results || [])];
        if (combinedResults.length >= 25) {
          try {
            const saavnP2Url = `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=40&p=2&q=${encodeURIComponent(effectiveQuery)}`;
            const p2Res = await fetch(saavnP2Url, { signal: signal || AbortSignal.timeout(4000) });
            if (p2Res.ok) {
              const p2Data = await p2Res.json();
              if (Array.isArray(p2Data.results)) {
                combinedResults.push(...p2Data.results);
              }
            }
          } catch {}
        }
        for (const item of combinedResults) {
          const rawTitle = (item.title || item.song || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
          // Extract artists: prioritize artistMap.primary_artists, then singers, then primary_artists, then subtitle
          let rawArtist = '';
          const primaryArtists = item.more_info?.artistMap?.primary_artists;
          if (Array.isArray(primaryArtists) && primaryArtists.length > 0) {
            rawArtist = primaryArtists.map((a: any) => a.name).filter(Boolean).join(', ');
          }
          if (!rawArtist) {
            rawArtist = (item.singers || item.primary_artists || item.more_info?.music || (item.subtitle ? item.subtitle.split('-')[0].trim() : '') || '').replace(/&amp;/g, '&');
          }
          const title = rawTitle.trim();
          const artist = rawArtist.trim();
          const key = this.extractCoreTrackKey(title, artist);
          if (seenTrackKeys.has(key)) continue;
          seenTrackKeys.add(key);

          let artwork = item.image || '';
          if (artwork) {
            artwork = artwork.replace('150x150', '500x500').replace('50x50', '500x500');
          }

          const rawDuration = parseInt(item.more_info?.duration || item.duration, 10);
          const duration = !isNaN(rawDuration) && rawDuration > 0 ? rawDuration : 210;
          const album = (item.more_info?.album || item.album || 'Single').replace(/&amp;/g, '&');

          // Always route online JioSaavn track through embedded server to decrypt full-length 320kbps stream
          const audioUrl = `${this.getBaseUrl()}/tracks/online/saavn_${item.id}/stream`;

          const primaryArtist = trackIntelligenceService.extractArtists(artist).primary || artist;
          fallbackTracks.push({
            id: `saavn_${item.id}`,
            title: title || 'Unknown Title',
            artist: artist || 'Unknown Artist',
            artistId: `artist_${encodeURIComponent(primaryArtist)}__${encodeURIComponent(primaryArtist)}`,
            album,
            albumId: item.more_info?.album_id || item.albumid ? `saavn_album_${item.more_info?.album_id || item.albumid}` : undefined,
            artwork,
            duration,
            audioUrl: this.normalizeAudioUrl(audioUrl, `saavn_${item.id}`),
            isOnline: true,
            codec: 'AAC',
            bitrate: 320,
            qualityTier: 'HIGH',
            year: item.year ? parseInt(item.year, 10) : 2024,
            genre: item.language || 'Soundtrack',
          });
        }
      }
    } catch (saavnErr) {
      console.warn('[ApiClient] JioSaavn fallback search failed:', saavnErr);
    }

    // 2. Query iTunes Music API as complementary catalog ONLY if fewer than 3 full-length tracks found
    if (fallbackTracks.length < 3) {
      try {
        const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=${limit}`;
        const res = await fetch(itunesUrl, { signal: signal || AbortSignal.timeout(5000) });
        if (res.ok) {
          const data = await res.json();
          const results = data.results || [];
          for (const item of results) {
            const key = `${(item.trackName || '').toLowerCase()}_${(item.artistName || '').toLowerCase()}`;
            if (seenTrackKeys.has(key)) continue;
            seenTrackKeys.add(key);

            const artwork = item.artworkUrl100 ? item.artworkUrl100.replace('100x100bb', '600x600bb') : '';
            const audioUrl = `${this.getBaseUrl()}/tracks/online/itunes_${item.trackId}/stream`;

            const primaryArtist = trackIntelligenceService.extractArtists(item.artistName || 'Unknown Artist').primary;
            fallbackTracks.push({
              id: `itunes_${item.trackId}`,
              title: item.trackName || 'Unknown Title',
              artist: item.artistName || 'Unknown Artist',
              artistId: `artist_${encodeURIComponent(primaryArtist)}__${encodeURIComponent(primaryArtist)}`,
              album: item.collectionName || 'Single',
              albumId: item.collectionId ? `itunes_album_${item.collectionId}` : undefined,
              artwork,
              duration: Math.round((item.trackTimeMillis || 180000) / 1000),
              audioUrl: this.normalizeAudioUrl(audioUrl, `itunes_${item.trackId}`),
              previewUrl: item.previewUrl || '',
              isOnline: true,
              codec: 'AAC',
              bitrate: 256,
              qualityTier: 'STANDARD',
              year: item.releaseDate ? new Date(item.releaseDate).getFullYear() : 2024,
              genre: item.primaryGenreName || 'Pop',
            });
          }
        }
      } catch (itunesErr) {
        console.warn('[ApiClient] iTunes fallback search failed:', itunesErr);
      }
    }

    // 3. Query Audius Decentralized Network as legitimate full-length 320kbps MP3 source
    if (fallbackTracks.length < 5) {
      try {
        const audiusUrl = `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=AURA`;
        const res = await fetch(audiusUrl, { signal: signal || AbortSignal.timeout(5000) });
        if (res.ok) {
          const data = await res.json();
          const results = data.data || [];
          for (const item of results) {
            const rawId = item.id || item.track_id;
            if (!rawId) continue;
            const trackId = `audius_${rawId}`;
            const key = `${(item.title || '').toLowerCase()}_${(item.user?.name || '').toLowerCase()}`;
            if (seenTrackKeys.has(key)) continue;
            seenTrackKeys.add(key);

            const artwork = item.artwork?.['480x480'] || item.artwork?.['1000x1000'] || item.artwork?.['150x150'] || '';
            const audioUrl = `${this.getBaseUrl()}/tracks/online/${trackId}/stream`;

            fallbackTracks.push({
              id: trackId,
              title: item.title || 'Unknown Title',
              artist: item.user?.name || 'Unknown Artist',
              artistId: `audius_artist_${encodeURIComponent(item.user?.name || 'unknown')}`,
              album: item.title || 'Audius Single',
              albumId: `audius_album_${rawId}`,
              artwork,
              duration: Math.round(item.duration || 180),
              audioUrl: this.normalizeAudioUrl(audioUrl, trackId),
              isOnline: true,
              codec: 'MP3',
              bitrate: 320,
              qualityTier: 'HIGH',
              genre: item.genre || 'Electronic',
              year: item.release_date ? new Date(item.release_date).getFullYear() : 2024,
            });
          }
        }
      } catch (audiusErr) {
        console.warn('[ApiClient] Audius fallback search failed:', audiusErr);
      }
    }

    const artistCounts = new Map<string, { count: number; artist: Artist }>();
    const albumMap = new Map<string, Album>();
    const normQuery = trackIntelligenceService.normalizeString(query);
    const normCanonical = trackIntelligenceService.normalizeString(canonicalArtist);

    if (resolvedOfficialArtist) {
      const normResolved = trackIntelligenceService.normalizeString(resolvedOfficialArtist.name);
      artistCounts.set(normResolved, {
        count: 500,
        artist: resolvedOfficialArtist,
      });
    }

    for (const alb of officialAlbums) {
      if (!albumMap.has(alb.title)) {
        albumMap.set(alb.title, alb);
      }
    }

    for (const t of fallbackTracks) {
      const { primary } = trackIntelligenceService.extractArtists(t.artist);
      const cleanName = primary.trim();
      if (!cleanName || cleanName.length < 2) continue;
      const normName = trackIntelligenceService.normalizeString(cleanName);
      if (!normName) continue;

      // Only include genuine verified artists!
      // Strictly filters out fan pages, remix channels, unverified users, and secondary credits
      const isVerified = trackIntelligenceService.isVerifiedArtist(cleanName);
      if (!isVerified) continue;

      const existing = artistCounts.get(normName);
      if (existing) {
        existing.count += 1;
      } else {
        artistCounts.set(normName, {
          count: 1,
          artist: {
            id: `artist_${encodeURIComponent(cleanName)}__${encodeURIComponent(cleanName)}`,
            name: cleanName,
            avatar: t.artwork,
            genre: t.genre || 'Soundtrack',
            verified: true,
            trackIds: [],
          },
        });
      }

      if (t.album && !albumMap.has(t.album)) {
        albumMap.set(t.album, {
          id: t.albumId || `album_${encodeURIComponent(t.album)}`,
          title: t.album,
          artist: primary,
          artistId: t.artistId,
          artwork: t.artwork,
          year: t.year || 2024,
          genre: t.genre || 'Soundtrack',
          trackCount: 1,
          trackIds: [],
        });
      }
    }

    const sortedArtists = Array.from(artistCounts.values())
      .sort((a, b) => {
        const normA = trackIntelligenceService.normalizeString(a.artist.name);
        const normB = trackIntelligenceService.normalizeString(b.artist.name);

        const aExact = (normA === normCanonical || normA === normQuery) ? 1000 : 0;
        const bExact = (normB === normCanonical || normB === normQuery) ? 1000 : 0;
        if (aExact !== bExact) return bExact - aExact;

        const aPrefix = (normA.startsWith(normCanonical) || normA.startsWith(normQuery)) ? 500 : 0;
        const bPrefix = (normB.startsWith(normCanonical) || normB.startsWith(normQuery)) ? 500 : 0;
        if (aPrefix !== bPrefix) return bPrefix - aPrefix;

        const aContains = (normA.includes(normQuery) || normA.includes(normCanonical)) ? 200 : 0;
        const bContains = (normB.includes(normQuery) || normB.includes(normCanonical)) ? 200 : 0;
        if (aContains !== bContains) return bContains - aContains;

        return b.count - a.count;
      })
      .map((entry) => entry.artist);

    const sortedAlbums = Array.from(albumMap.values()).sort((a, b) => {
      const ta = (a.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const tb = (b.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const sa =
        (ta === normQuery ? 2500 : ta.startsWith(normQuery) ? 1400 : ta.includes(normQuery) ? 500 : 0) +
        ((a.trackCount || 1) >= 3 ? 600 : 0);
      const sb =
        (tb === normQuery ? 2500 : tb.startsWith(normQuery) ? 1400 : tb.includes(normQuery) ? 500 : 0) +
        ((b.trackCount || 1) >= 3 ? 600 : 0);
      return sb - sa;
    });

    const sortedTracks = [...fallbackTracks].sort((a, b) => {
      const na = (a.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const nb = (b.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const ala = (a.album || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const alb = (b.album || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const aa = (a.artist || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const ab = (b.artist || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const sa =
        (na === normQuery ? 2500 : na.startsWith(normQuery) ? 1200 : na.includes(normQuery) ? 700 : 0) +
        (ala === normQuery ? 900 : ala.includes(normQuery) ? 450 : 0) +
        (aa.includes(normCanonical) ? 400 : 0) +
        (a.id.startsWith('saavn_') ? 300 : 0) +
        ((a.year || 2020) >= 2025 ? 80 : 0);
      const sb =
        (nb === normQuery ? 2500 : nb.startsWith(normQuery) ? 1200 : nb.includes(normQuery) ? 700 : 0) +
        (alb === normQuery ? 900 : alb.includes(normQuery) ? 450 : 0) +
        (ab.includes(normCanonical) ? 400 : 0) +
        (b.id.startsWith('saavn_') ? 300 : 0) +
        ((b.year || 2020) >= 2025 ? 80 : 0);
      return sb - sa;
    });

    return {
      tracks: sortedTracks.slice(0, Math.max(limit, 45)),
      artists: sortedArtists,
      albums: sortedAlbums,
    };
  }

  public async searchOnline(query: string, limit = 20, signal?: AbortSignal): Promise<Track[]> {
    const res = await this.searchOnlineCatalog(query, undefined, limit, signal);
    return res.tracks;
  }

  public async getOnlineArtist(artistId: string): Promise<Artist | null> {
    const cacheKey = `artist_${artistId}`;
    const cached = this.getCached<Artist>(cacheKey);
    if (cached) return cached;

    if (this.inFlight.has(cacheKey)) {
      return this.inFlight.get(cacheKey)!;
    }

    const reqPromise = (async () => {
      try {
        let art: any = null;
        try {
          const res = await fetch(`${this.getBaseUrl()}/tracks/online/artist/${encodeURIComponent(artistId)}`, {
            headers: this.getHeaders(),
            signal: AbortSignal.timeout(6000),
          });
          if (res.ok) {
            const json = await res.json();
            if (json.success && json.data) {
              art = json.data;
              if (art.name && ((Array.isArray(art.topTracks) && art.topTracks.length > 0) || (Array.isArray(art.albums) && art.albums.length > 0))) {
                const rawTopTracks: Track[] = (art.topTracks || []).map((t: any) => ({
                  ...t,
                  audioUrl: this.normalizeAudioUrl(t.audioUrl, t.id),
                  artwork: t.artworkUrl || t.artwork,
                }));
                const allAlbums: Album[] = (art.albums || []).map((alb: any) => ({
                  ...alb,
                  artwork: alb.artworkUrl || alb.artwork,
                }));
                const rawSingles: Album[] = (art.singles || []).map((s: any) => ({
                  ...s,
                  artwork: s.artworkUrl || s.artwork,
                }));

                const normSearchName = trackIntelligenceService.normalizeString(art.name);
                const popularTracks: Track[] = [];
                const featuredTracks: Track[] = [];

                for (const t of rawTopTracks) {
                  const { primary, all } = trackIntelligenceService.extractArtists(t.artist || '');
                  const normPrimary = trackIntelligenceService.normalizeString(primary);
                  const normAll = all.map((a) => trackIntelligenceService.normalizeString(a));

                  if (
                    normPrimary === normSearchName ||
                    (normSearchName.length >= 4 && (normPrimary.startsWith(normSearchName) || normSearchName.startsWith(normPrimary)))
                  ) {
                    popularTracks.push(t);
                  } else if (
                    normAll.some(
                      (a) =>
                        a === normSearchName ||
                        (normSearchName.length >= 4 && (a.startsWith(normSearchName) || normSearchName.startsWith(a)))
                    )
                  ) {
                    featuredTracks.push(t);
                  }
                }

                const fullAlbums: Album[] = [];
                const singles: Album[] = [...rawSingles];
                const eps: Album[] = [];
                const soundtracks: Album[] = [];
                const otherReleases: Album[] = [];

                for (const alb of allAlbums) {
                  const lower = (alb.title || '').toLowerCase();
                  const count = alb.trackCount || 6;
                  if (
                    lower.includes('soundtrack') ||
                    lower.includes('original motion picture') ||
                    lower.includes('ost') ||
                    lower.includes('score') ||
                    lower.includes('bgm') ||
                    lower.includes('theme')
                  ) {
                    alb.releaseType = 'soundtrack';
                    soundtracks.push(alb);
                  } else if (lower.includes('- single') || lower.includes('(single)') || count <= 2) {
                    alb.releaseType = 'single';
                    singles.push(alb);
                  } else if (lower.includes('ep') || (count >= 3 && count <= 4)) {
                    alb.releaseType = 'ep';
                    eps.push(alb);
                  } else if (count >= 5) {
                    alb.releaseType = 'album';
                    fullAlbums.push(alb);
                  } else {
                    alb.releaseType = 'other';
                    otherReleases.push(alb);
                  }
                }

                const effectiveTopTracks = popularTracks.length > 0 ? popularTracks : (rawTopTracks.length > 0 ? rawTopTracks : []);

                const result: Artist = {
                  id: art.id || artistId,
                  name: art.name,
                  avatar: art.avatar,
                  genre: art.genre || 'Soundtrack / Pop',
                  verified: !!art.verified,
                  monthlyListeners: art.monthlyListeners || art.fanCount,
                  trackIds: effectiveTopTracks.map((t) => t.id),
                  topTracks: effectiveTopTracks,
                  albums: fullAlbums,
                  singles,
                  eps,
                  soundtracks,
                  featured: featuredTracks,
                  otherReleases,
                };
                this.setCache(cacheKey, result, 30 * 60 * 1000);
                return result;
              }
            }
          }
        } catch (embeddedErr) {
          console.warn('[ApiClient] Embedded artist fetch failed, falling back to direct provider:', embeddedErr);
        }

        // Multi-page pagination and resilient direct provider fallback
        let resolvedName = art?.name;
        if (!resolvedName) {
          const dec = decodeURIComponent(artistId).replace(/^(itunes_artist_|artist_|saavn_artist_)/, '');
          if (dec.includes('__')) {
            const parts = dec.split('__');
            resolvedName = parts[1] || parts[0];
          } else {
            resolvedName = dec;
          }
        }
        let searchName = resolvedName ? trackIntelligenceService.extractArtists(resolvedName).primary : '';

        // Fetch multi-page releases from online catalog if we have an artist name
        const extraAlbums: any[] = [];
        const extraTracks: Track[] = [];

        if (searchName && !/^\d+$/.test(searchName)) {
          try {
            const albumPromises = [1, 2, 3, 4].map((page) =>
              fetch(
                `https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=${encodeURIComponent(
                  searchName
                )}&n=30&p=${page}`,
                { signal: AbortSignal.timeout(5000) }
              )
            );

            const itunesAlbumPromise = fetch(
              `https://itunes.apple.com/search?term=${encodeURIComponent(searchName)}&entity=album&limit=100&country=IN`,
              { signal: AbortSignal.timeout(5000) }
            );

            const itunesTrackPromise = fetch(
              `https://itunes.apple.com/search?term=${encodeURIComponent(searchName)}&media=music&entity=song&limit=50&country=IN`,
              { signal: AbortSignal.timeout(5000) }
            );

            const saavnTrackPromise = fetch(
              `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=50&p=1&q=${encodeURIComponent(
                searchName
              )}`,
              { signal: AbortSignal.timeout(5000) }
            );

            const [settledAlbums, itunesAlbRes, itunesTrkRes, saavnTrkRes] = await Promise.all([
              Promise.allSettled(albumPromises),
              itunesAlbumPromise.then((r) => (r.ok ? r.json() : null)).catch(() => null),
              itunesTrackPromise.then((r) => (r.ok ? r.json() : null)).catch(() => null),
              saavnTrackPromise.then((r) => (r.ok ? r.json() : null)).catch(() => null),
            ]);

            // JioSaavn Albums
            for (const r of settledAlbums) {
              if (r.status === 'fulfilled' && r.value.ok) {
                const json = await r.value.json();
                if (Array.isArray(json?.results)) {
                  for (const alb of json.results) {
                    extraAlbums.push({
                      id: `saavn_album_${alb.id}`,
                      title: alb.title ? alb.title.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#039;/g, "'") : 'Album',
                      artist: alb.artist || alb.music || searchName,
                      artistId,
                      artwork: alb.image ? alb.image.replace('150x150.jpg', '500x500.jpg') : '',
                      year: alb.year ? Number(alb.year) : 2024,
                      genre: alb.language || 'Soundtrack',
                      trackCount: alb.more_info?.song_pids ? alb.more_info.song_pids.split(',').length : 6,
                    });
                  }
                }
              }
            }

            // iTunes Albums
            if (itunesAlbRes?.results && Array.isArray(itunesAlbRes.results)) {
              for (const item of itunesAlbRes.results) {
                extraAlbums.push({
                  id: `itunes_album_${item.collectionId}`,
                  title: item.collectionName || 'Album',
                  artist: item.artistName || searchName,
                  artistId,
                  artwork: item.artworkUrl100 ? item.artworkUrl100.replace('100x100bb', '600x600bb') : '',
                  year: item.releaseDate ? new Date(item.releaseDate).getFullYear() : 2024,
                  genre: item.primaryGenreName || 'Pop',
                  trackCount: item.trackCount || 6,
                });
              }
            }

            // JioSaavn Tracks
            if (saavnTrkRes?.results && Array.isArray(saavnTrkRes.results)) {
              for (const item of saavnTrkRes.results) {
                const title = (item.song || item.title || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'");
                const artist = (item.singers || item.primary_artists || '').replace(/&amp;/g, '&');
                let artwork = item.image ? item.image.replace('150x150', '500x500') : '';
                let audioUrl = item.media_url || item.media_preview_url || `${this.getBaseUrl()}/tracks/online/saavn_${item.id}/stream`;

                extraTracks.push({
                  id: `saavn_${item.id}`,
                  title: title || 'Unknown Title',
                  artist: artist || searchName,
                  artistId,
                  album: (item.album || 'Single').replace(/&amp;/g, '&'),
                  albumId: item.albumid ? `saavn_album_${item.albumid}` : undefined,
                  artwork,
                  duration: parseInt(item.duration, 10) || 180,
                  audioUrl: this.normalizeAudioUrl(audioUrl, `saavn_${item.id}`),
                  isOnline: true,
                  codec: 'AAC',
                  bitrate: 320,
                  qualityTier: 'HIGH',
                  year: item.year ? parseInt(item.year, 10) : 2024,
                  genre: item.language || 'Soundtrack',
                });
              }
            }

            // iTunes Tracks
            if (itunesTrkRes?.results && Array.isArray(itunesTrkRes.results)) {
              for (const item of itunesTrkRes.results) {
                extraTracks.push({
                  id: `itunes_${item.trackId}`,
                  title: item.trackName || 'Unknown Title',
                  artist: item.artistName || searchName,
                  artistId,
                  album: item.collectionName || 'Single',
                  albumId: item.collectionId ? `itunes_album_${item.collectionId}` : undefined,
                  artwork: item.artworkUrl100 ? item.artworkUrl100.replace('100x100bb', '600x600bb') : '',
                  duration: Math.round((item.trackTimeMillis || 180000) / 1000),
                  audioUrl: this.normalizeAudioUrl(`${this.getBaseUrl()}/tracks/online/itunes_${item.trackId}/stream`, `itunes_${item.trackId}`),
                  previewUrl: item.previewUrl || '',
                  isOnline: true,
                  codec: 'AAC',
                  bitrate: 256,
                  qualityTier: 'STANDARD',
                  year: item.releaseDate ? new Date(item.releaseDate).getFullYear() : 2024,
                  genre: item.primaryGenreName || 'Pop',
                });
              }
            }
          } catch (multiPageErr) {
            console.warn('[ApiClient] Multi-page discography fetch error:', multiPageErr);
          }
        }

        // Combine backend albums + multi-page provider albums
        const allRawAlbums = [...(art?.albums || []), ...extraAlbums];

        // Deduplicate releases by normalized title and year
        const seenAlbums = new Map<string, Album>();
        const normalizeTitle = (t: string) =>
          (t || '')
            .toLowerCase()
            .replace(/\(from "[^"]*"\)/gi, '')
            .replace(/\(from [^)]*\)/gi, '')
            .replace(/\(original motion picture soundtrack\)/gi, '')
            .replace(/- single/gi, '')
            .replace(/[^a-z0-9]/g, '')
            .trim();

        for (const alb of allRawAlbums) {
          if (!alb || !alb.title) continue;
          const key = normalizeTitle(alb.title);
          if (!seenAlbums.has(key) || (alb.trackCount && (alb.trackCount > (seenAlbums.get(key)?.trackCount || 0)))) {
            seenAlbums.set(key, {
              id: alb.id,
              title: alb.title,
              artist: alb.artist || searchName,
              artistId: alb.artistId || artistId,
              artwork: alb.artwork || alb.image || '',
              year: alb.year || 2024,
              genre: alb.genre || 'Soundtrack',
              trackCount: alb.trackCount || 6,
              trackIds: [],
              isOfficial: true,
            });
          }
        }

        const consolidatedAlbums = Array.from(seenAlbums.values()).sort(
          (a, b) => (b.year || 0) - (a.year || 0)
        );

        // Categorize into discography sections
        const fullAlbums: Album[] = [];
        const singles: Album[] = [];
        const eps: Album[] = [];
        const soundtracks: Album[] = [];
        const otherReleases: Album[] = [];

        for (const alb of consolidatedAlbums) {
          const lower = alb.title.toLowerCase();
          const count = alb.trackCount || 6;

          if (
            lower.includes('soundtrack') ||
            lower.includes('original motion picture') ||
            lower.includes('ost') ||
            lower.includes('from "') ||
            lower.includes('film') ||
            lower.includes('score') ||
            lower.includes('theme')
          ) {
            alb.releaseType = 'soundtrack';
            soundtracks.push(alb);
          } else if (lower.includes('- single') || lower.includes('(single)') || count <= 2) {
            alb.releaseType = 'single';
            singles.push(alb);
          } else if (lower.includes('ep') || (count >= 3 && count <= 4)) {
            alb.releaseType = 'ep';
            eps.push(alb);
          } else if (count >= 5) {
            alb.releaseType = 'album';
            fullAlbums.push(alb);
          } else {
            alb.releaseType = 'other';
            otherReleases.push(alb);
          }
        }

        const combinedRawTracks: Track[] = [
          ...(art?.topTracks || []).map((t: any) => ({
            ...t,
            audioUrl: this.normalizeAudioUrl(t.audioUrl, t.id),
            artwork: t.artworkUrl || t.artwork,
          })),
          ...extraTracks,
        ];

        // Deduplicate tracks by title and artist
        const seenTrackMap = new Map<string, Track>();
        for (const t of combinedRawTracks) {
          if (!t.title) continue;
          const key = `${t.title.toLowerCase().trim()}__${(t.artist || '').toLowerCase().trim()}`;
          if (!seenTrackMap.has(key)) {
            seenTrackMap.set(key, t);
          }
        }
        const rawTopTracks: Track[] = Array.from(seenTrackMap.values());

        // Separate popular hits vs featured appearances
        const popularTracks: Track[] = [];
        const featuredTracks: Track[] = [];
        const normSearchName = trackIntelligenceService.normalizeString(searchName);

        for (const t of rawTopTracks) {
          const { primary, all } = trackIntelligenceService.extractArtists(t.artist);
          const normPrimary = trackIntelligenceService.normalizeString(primary);
          const normAll = all.map((a) => trackIntelligenceService.normalizeString(a));

          if (normPrimary === normSearchName) {
            popularTracks.push(t);
          } else if (normAll.includes(normSearchName)) {
            featuredTracks.push(t);
          } else if (
            normSearchName.length >= 4 &&
            (normPrimary.startsWith(normSearchName) || normSearchName.startsWith(normPrimary))
          ) {
            popularTracks.push(t);
          }
        }

        // Verification check:
        // Mark verified if backend confirms, recognized canonical verified artist, or canonical provider artist
        const isVerified = !!(art?.verified || trackIntelligenceService.isVerifiedArtist(searchName) || (art?.id && (art.id.startsWith('saavn_artist_') || art.id.startsWith('itunes_artist_')) && art.name));

        const result: Artist = {
          id: art?.id || artistId,
          name: searchName,
          avatar: art?.avatar || consolidatedAlbums[0]?.artwork || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500',
          genre: art?.genre || consolidatedAlbums[0]?.genre || 'Soundtrack / Pop',
          verified: isVerified,
          trackIds: popularTracks.map((t) => t.id),
          topTracks: popularTracks.length > 0 ? popularTracks : rawTopTracks,
          albums: fullAlbums,
          singles,
          eps,
          soundtracks,
          featured: featuredTracks,
          otherReleases,
        };

        this.setCache(cacheKey, result, 30 * 60 * 1000);
        return result;
      } catch (err) {
        console.warn('[ApiClient] getOnlineArtist error:', err);
        return null;
      } finally {
        this.inFlight.delete(cacheKey);
      }
    })();

    this.inFlight.set(cacheKey, reqPromise);
    return reqPromise;
  }

  public async getOnlineAlbum(albumId: string): Promise<Album | null> {
    const cacheKey = `album_${albumId}`;
    const cached = this.getCached<Album>(cacheKey);
    if (cached) return cached;

    if (this.inFlight.has(cacheKey)) {
      return this.inFlight.get(cacheKey)!;
    }

    const reqPromise = (async () => {
      try {
        // 1. Primary: Query Embedded Android Backend (15s resilient timeout for multi-step provider resolution)
        const res = await fetch(`${this.getBaseUrl()}/tracks/online/album/${encodeURIComponent(albumId)}`, {
          headers: this.getHeaders(),
          signal: AbortSignal.timeout(15000),
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            const alb = json.data;
            const rawTracks = alb.tracks || [];
            if (rawTracks.length > 0) {
              const tracks: Track[] = rawTracks.map((t: any) => ({
                ...t,
                audioUrl: this.normalizeAudioUrl(t.audioUrl, t.id),
                artwork: t.artworkUrl || t.artwork,
              }));

              const result: Album = {
                id: alb.id || albumId,
                title: alb.title,
                artist: alb.artist,
                artistId: alb.artistId,
                artwork: alb.artwork,
                year: alb.year,
                genre: alb.genre,
                trackCount: alb.trackCount || tracks.length,
                trackIds: tracks.map((t) => t.id),
                tracks,
              };

              this.setCache(cacheKey, result, 30 * 60 * 1000);
              return result;
            }
          }
        }
      } catch (embeddedErr) {
        console.warn('[ApiClient] Embedded album fetch failed, trying direct provider fallback:', embeddedErr);
      }

      // 2. Resilient Direct Provider Fallback (ensures 100% reliability if local backend is starting or offline)
      try {
        // Case A: iTunes Album
        if (albumId.startsWith('itunes_album_')) {
          const cleanId = albumId.replace('itunes_album_', '');
          const itunesRes = await fetch(`https://itunes.apple.com/lookup?id=${cleanId}&entity=song`, {
            signal: AbortSignal.timeout(6000),
          });
          if (itunesRes.ok) {
            const itunesData = await itunesRes.json();
            const results = itunesData.results || [];
            if (results.length > 0) {
              const col = results[0];
              const tracks: Track[] = results.slice(1).map((item: any) => ({
                id: `itunes_${item.trackId}`,
                title: item.trackName,
                artist: item.artistName,
                artistId: `artist_${encodeURIComponent(item.artistName)}`,
                album: col.collectionName,
                albumId,
                artwork: item.artworkUrl100 ? item.artworkUrl100.replace('100x100bb', '600x600bb') : '',
                duration: Math.round((item.trackTimeMillis || 180000) / 1000),
                audioUrl: this.normalizeAudioUrl(`${this.getBaseUrl()}/tracks/online/itunes_${item.trackId}/stream`, `itunes_${item.trackId}`),
                previewUrl: item.previewUrl || '',
                isOnline: true,
                codec: 'AAC',
                bitrate: 256,
                qualityTier: 'STANDARD',
                year: col.releaseDate ? new Date(col.releaseDate).getFullYear() : 2024,
              }));

              const result: Album = {
                id: albumId,
                title: col.collectionName,
                artist: col.artistName,
                artistId: `artist_${encodeURIComponent(col.artistName)}`,
                artwork: col.artworkUrl100 ? col.artworkUrl100.replace('100x100bb', '600x600bb') : '',
                year: col.releaseDate ? new Date(col.releaseDate).getFullYear() : 2024,
                genre: col.primaryGenreName || 'Soundtrack',
                trackCount: tracks.length,
                trackIds: tracks.map((t) => t.id),
                tracks,
              };

              this.setCache(cacheKey, result, 30 * 60 * 1000);
              return result;
            }
          }
        }

        // Case B: JioSaavn Album or Numeric ID
        const saavnId = albumId.replace('saavn_album_', '');
        const saavnUrl = `https://www.jiosaavn.com/api.php?__call=content.getAlbumDetails&albumid=${saavnId}&_format=json&_marker=0&api_version=4&ctx=web6dot0`;
        const saavnRes = await fetch(saavnUrl, { signal: AbortSignal.timeout(6000) });
        if (saavnRes.ok) {
          const saavnData = await saavnRes.json();
          if (saavnData && (saavnData.title || saavnData.name)) {
            const title = saavnData.title || saavnData.name;
            const artist = saavnData.primary_artists || saavnData.music || saavnData.subtitle || 'Various Artists';
            const artwork = saavnData.image ? saavnData.image.replace(/150x150|50x50/, '500x500') : '';
            const year = parseInt(saavnData.year) || 2024;
            const genre = saavnData.language || 'Soundtrack';

            const rawSongs = saavnData.list || saavnData.songs || [];
            const tracks: Track[] = rawSongs.map((s: any) => ({
              id: `saavn_${s.id}`,
              title: s.song || s.title,
              artist: s.primary_artists || s.singers || s.more_info?.music || artist,
              artistId: `artist_${encodeURIComponent(s.primary_artists || s.more_info?.music || artist)}`,
              album: title,
              albumId,
              artwork: s.image ? s.image.replace(/150x150|50x50/, '500x500') : artwork,
              duration: parseInt(s.more_info?.duration || s.duration || '210', 10) || 210,
              audioUrl: `${this.getBaseUrl()}/tracks/online/saavn_${s.id}/stream`,
              isOnline: true,
              codec: 'AAC',
              bitrate: 320,
              qualityTier: 'HIGH',
              year,
            }));

            if (tracks.length > 0) {
              const result: Album = {
                id: albumId,
                title,
                artist,
                artistId: `artist_${encodeURIComponent(artist)}`,
                artwork,
                year,
                genre,
                trackCount: tracks.length,
                trackIds: tracks.map((t) => t.id),
                tracks,
              };

              this.setCache(cacheKey, result, 30 * 60 * 1000);
              return result;
            }
          }
        }

        // Case C: Clean Title Search Fallback (if albumId was a title, or direct numeric lookup yielded 0 tracks)
        const cleanQuery = decodeURIComponent(albumId)
          .replace(/^(saavn_album_|itunes_album_|album_)/, '')
          .replace(/_/g, ' ')
          .replace(/\(from "[^"]*"\)/gi, '')
          .trim();

        const coreTitle = cleanQuery
          .replace(/\s*\([^)]*(?:score|soundtrack|ost|bgm|motion\s*picture|original)[^)]*\)/gi, '')
          .replace(/\b(original\s+background\s+score|background\s+score|original\s+score|soundtrack|ost|bgm|original\s+motion\s+picture\s+soundtrack)\b/gi, '')
          .trim();

        if (cleanQuery && !/^\d+$/.test(cleanQuery)) {
          // 1. Search JioSaavn for real numeric album ID using core title + smart candidate matching
          try {
            const searchQuery = coreTitle || cleanQuery;
            const searchAlbUrl = `https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=${encodeURIComponent(searchQuery)}&n=15&p=1`;
            const albSearchRes = await fetch(searchAlbUrl, { signal: AbortSignal.timeout(5000) });
            if (albSearchRes.ok) {
              const albJson = await albSearchRes.json();
              const albResults = albJson.results || [];
              if (albResults.length > 0) {
                const normQuery = cleanQuery.toLowerCase().replace(/[^a-z0-9]/g, '');
                const normCore = coreTitle.toLowerCase().replace(/[^a-z0-9]/g, '');
                const wantsScore = /score|soundtrack|ost|bgm/i.test(cleanQuery);

                let bestAlb = albResults.find((r: any) => {
                  const rNorm = (r.title || r.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                  return rNorm === normQuery;
                });

                if (!bestAlb && wantsScore) {
                  bestAlb = albResults.find((r: any) => {
                    const rTitle = (r.title || r.name || '').toLowerCase();
                    const rNorm = rTitle.replace(/[^a-z0-9]/g, '');
                    return /score|soundtrack|ost|bgm/i.test(rTitle) && (!normCore || rNorm.includes(normCore) || normCore.includes(rNorm));
                  });
                }

                if (!bestAlb && normCore) {
                  bestAlb = albResults.find((r: any) => {
                    const rNorm = (r.title || r.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                    return rNorm.includes(normCore) || normCore.includes(rNorm);
                  });
                }

                if (!bestAlb) {
                  bestAlb = albResults[0];
                }

                const foundNumericId = bestAlb.id;
                if (foundNumericId && /^\d+$/.test(foundNumericId)) {
                  const resolvedAlb = await this.getOnlineAlbum(`saavn_album_${foundNumericId}`);
                  if (resolvedAlb && resolvedAlb.tracks && resolvedAlb.tracks.length > 0) {
                    const resWithOriginalId = { ...resolvedAlb, id: albumId };
                    this.setCache(cacheKey, resWithOriginalId, 30 * 60 * 1000);
                    return resWithOriginalId;
                  }
                }
              }
            }
          } catch (saavnSearchErr) {
            console.warn('[ApiClient] JioSaavn album search fallback failed:', saavnSearchErr);
          }

          // 2. Fallback to iTunes Album Search
          try {
            const itunesSearchUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanQuery)}&country=IN&entity=album&limit=3`;
            const itunesRes = await fetch(itunesSearchUrl, { signal: AbortSignal.timeout(5000) });
            if (itunesRes.ok) {
              const itData = await itunesRes.json();
              const itResults = itData.results || [];
              if (itResults.length > 0 && itResults[0].collectionId) {
                const resolvedItAlb = await this.getOnlineAlbum(`itunes_album_${itResults[0].collectionId}`);
                if (resolvedItAlb && resolvedItAlb.tracks && resolvedItAlb.tracks.length > 0) {
                  const resWithOriginalId = { ...resolvedItAlb, id: albumId };
                  this.setCache(cacheKey, resWithOriginalId, 30 * 60 * 1000);
                  return resWithOriginalId;
                }
              }
            }
          } catch (itunesSearchErr) {
            console.warn('[ApiClient] iTunes album search fallback failed:', itunesSearchErr);
          }

          // 3. Fallback to Song Search and group by Album (querying core clean title)
          try {
            const searchCatalogRes = await this.searchOnlineCatalog(coreTitle || cleanQuery, undefined, 50);
            if (searchCatalogRes && searchCatalogRes.tracks && searchCatalogRes.tracks.length > 0) {
              const normTitle = cleanQuery.toLowerCase();
              const normCoreTitle = (coreTitle || cleanQuery).toLowerCase();
              const matchingTracks = searchCatalogRes.tracks.filter(
                (t) => {
                  const tAlb = (t.album || '').toLowerCase();
                  return tAlb.includes(normTitle) || normTitle.includes(tAlb) || tAlb.includes(normCoreTitle);
                }
              );
              const resolvedTracks = matchingTracks.length > 0 ? matchingTracks : searchCatalogRes.tracks;
              const first = resolvedTracks[0];
              const result: Album = {
                id: albumId,
                title: first?.album || cleanQuery,
                artist: first?.artist || 'Soundtrack',
                artistId: first?.artistId,
                artwork: first?.artwork || '',
                year: first?.year || 2024,
                genre: first?.genre || 'Soundtrack',
                trackCount: resolvedTracks.length,
                trackIds: resolvedTracks.map((t) => t.id),
                tracks: resolvedTracks,
              };
              this.setCache(cacheKey, result, 30 * 60 * 1000);
              return result;
            }
          } catch (catalogFallbackErr) {
            console.warn('[ApiClient] Catalog song fallback failed:', catalogFallbackErr);
          }
        }
      } catch (directErr) {
        console.error('[ApiClient] Direct album fallback failed:', directErr);
      } finally {
        this.inFlight.delete(cacheKey);
      }

      return null;
    })();

    this.inFlight.set(cacheKey, reqPromise);
    return reqPromise;
  }

  public async getPersonalizedHome(): Promise<PersonalizedHomeData | null> {
    const cacheKey = 'personalized_home';
    const cached = this.getCached<PersonalizedHomeData>(cacheKey);
    if (cached) return cached;

    const isTestEnv = typeof process !== 'undefined' && (process.env?.NODE_ENV === 'test' || !!process.env?.VITEST);
    const swrKey = 'aura_swr_personalized_home_v1';
    if (!isTestEnv && typeof localStorage !== 'undefined') {
      try {
        const rawSwr = localStorage.getItem(swrKey);
        if (rawSwr) {
          const parsed = JSON.parse(rawSwr);
          if (parsed && parsed.data && Date.now() - (parsed.ts || 0) < 30 * 60 * 1000) {
            this.setCache(cacheKey, parsed.data, 5 * 60 * 1000);
            this.fetchPersonalizedHomeFresh(cacheKey, swrKey).catch(() => {});
            return parsed.data;
          }
        }
      } catch {}
    }

    if (this.inFlight.has(cacheKey)) {
      return this.inFlight.get(cacheKey)!;
    }

    const req = this.fetchPersonalizedHomeFresh(cacheKey, isTestEnv ? null : swrKey);
    this.inFlight.set(cacheKey, req);
    return req;
  }

  private async fetchPersonalizedHomeFresh(
    cacheKey: string,
    swrKey: string | null
  ): Promise<PersonalizedHomeData | null> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/recommendations/home`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const json = await res.json();
      if (json.success && json.data) {
        const normalize = (tracks: Track[] = []) =>
          tracks.map((t: any) => ({
            ...t,
            audioUrl: t.audioUrl?.startsWith('http') || t.audioUrl?.startsWith('blob:')
              ? t.audioUrl
              : `${this.getHost()}${t.audioUrl}`,
            artwork: t.artworkUrl || t.artwork,
          }));

        const data: PersonalizedHomeData = {
          ...json.data,
          hasHistory: json.data.hasHistory !== undefined ? json.data.hasHistory : !json.data.isNewUser,
          isNewUser: json.data.isNewUser !== undefined ? json.data.isNewUser : !json.data.hasHistory,
          madeForYou: normalize(json.data.madeForYou),
          recentlyPlayed: normalize(json.data.recentlyPlayed),
          discoverNew: normalize(json.data.discoverNew),
          favoriteSounds: normalize(json.data.favoriteSounds),
          trending: normalize(json.data.trending),
          catalogStarter: normalize(json.data.catalogStarter),
          becauseYouListenedTo: json.data.becauseYouListenedTo
            ? {
                ...json.data.becauseYouListenedTo,
                seedTrack: {
                  ...json.data.becauseYouListenedTo.seedTrack,
                  artwork:
                    json.data.becauseYouListenedTo.seedTrack.artworkUrl ||
                    json.data.becauseYouListenedTo.seedTrack.artwork,
                },
                tracks: normalize(json.data.becauseYouListenedTo.tracks),
              }
            : null,
        };
        this.setCache(cacheKey, data, 5 * 60 * 1000);
        if (swrKey && typeof localStorage !== 'undefined') {
          try {
            localStorage.setItem(swrKey, JSON.stringify({ ts: Date.now(), data }));
          } catch {}
        }
        return data;
      }
      return null;
    } catch {
      return null;
    } finally {
      this.inFlight.delete(cacheKey);
    }
  }

  public async getRecentlyPlayed(limit = 20): Promise<Track[]> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/analytics/recent?limit=${limit}`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return [];
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        return json.data.map((t: any) => ({
          ...t,
          audioUrl: t.audioUrl?.startsWith('http') || t.audioUrl?.startsWith('blob:')
            ? t.audioUrl
            : `${this.getHost()}${t.audioUrl}`,
          artwork: t.artworkUrl || t.artwork,
        }));
      }
      return [];
    } catch {
      return [];
    }
  }

  // ============================================================
  // Devices & Remote Playback Synchronization
  // ============================================================
  public async registerDevice(data: {
    name: string;
    platform: string;
    browser?: string;
    userAgent?: string;
    deviceId?: string;
  }): Promise<AuraDevice | null> {
    try {
      const res = await this.fetchWithDiagnostics('/devices/register', {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(data),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    } catch {
      return null;
    }
  }

  public async getDevices(): Promise<AuraDevice[]> {
    try {
      const res = await this.fetchWithDiagnostics('/devices', {
        headers: this.getHeaders(),
      });
      if (!res.ok) return [];
      const json = await res.json();
      return json.success && Array.isArray(json.data) ? json.data : [];
    } catch {
      return [];
    }
  }

  public async deleteDevice(deviceId: string): Promise<boolean> {
    try {
      const res = await this.fetchWithDiagnostics(`/devices/${deviceId}`, {
        method: 'DELETE',
        headers: this.getHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  public async getPlaybackState(deviceId?: string): Promise<any> {
    try {
      const query = deviceId ? `?deviceId=${encodeURIComponent(deviceId)}` : '';
      const res = await this.fetchWithDiagnostics(`/devices/state${query}`, {
        headers: this.getHeaders(),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    } catch {
      return null;
    }
  }

  public async updatePlaybackState(payload: PlaybackStatePayload): Promise<any> {
    try {
      const res = await this.fetchWithDiagnostics('/devices/state', {
        method: 'PUT',
        headers: this.getHeaders(),
        body: JSON.stringify(payload),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    } catch {
      return null;
    }
  }

  public async transferPlayback(fromDeviceId: string, toDeviceId: string): Promise<any> {
    try {
      const res = await this.fetchWithDiagnostics('/devices/transfer', {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ fromDeviceId, toDeviceId }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    } catch {
      return null;
    }
  }
}

export interface DailyMix {
  id: string;
  title: string;
  subtitle: string;
  artwork: string;
  query: string;
  tracks?: Track[];
}

export interface PersonalizedHomeData {
  hasHistory: boolean;
  isNewUser?: boolean;
  topArtists: string[];
  topGenres: string[];
  madeForYou: Track[];
  recentlyPlayed: Track[];
  dailyMixes: DailyMix[];
  becauseYouListenedTo: {
    seedTrack: Track;
    reason: string;
    tracks: Track[];
  } | null;
  discoverNew: Track[];
  favoriteSounds: Track[];
  trending: Track[];
  curatedMixes: DailyMix[];
  catalogStarter: Track[];
}

export const apiClient = new ApiClient();
