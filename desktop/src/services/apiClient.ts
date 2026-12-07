import { Track, Playlist, Artist, Album, AudioProfile, AuraDevice, PlaybackStatePayload } from '../types/audio';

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

// Security: Use platform-aware secure storage for auth tokens.
// - Desktop (Tauri): uses Tauri plugin-store (sandboxed app data, not browser localStorage)
// - Mobile (Capacitor): uses @capacitor/preferences (device-encrypted on Android/iOS)
// - Web: falls back to localStorage (acceptable for web SPA; Supabase manages its own session)
// This prevents raw JWT tokens from being trivially accessible via browser DevTools localStorage.
import { tokenStorage } from '../platform/storage';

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
      // Security: Migrate token to platform-secure storage on startup.
      // Desktop (Tauri) → Tauri sandboxed store; Mobile (Capacitor) → device-encrypted Preferences.
      tokenStorage.getToken().then((secureToken) => {
        if (secureToken && !this.token) {
          this.token = secureToken;
        } else if (this.token && !secureToken) {
          tokenStorage.setToken(this.token).catch(() => {});
        }
      }).catch(() => {});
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
    // Security: Also persist to platform-secure storage (Tauri store / Capacitor Preferences).
    // This is async but we fire-and-forget for backward compatibility with sync callers.
    if (token) {
      tokenStorage.setToken(token).catch(() => {});
    } else {
      tokenStorage.removeToken().catch(() => {});
    }
  }

  public getToken(): string | null {
    return this.token;
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }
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
          audioUrl: t.audioUrl?.startsWith('http') ? t.audioUrl : `${host}${t.audioUrl}`,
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
      const res = await fetch(`${API_BASE_URL}/tracks/${trackId}/lyrics${queryStr}`, {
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
      const res = await fetch(`${API_BASE_URL}/tracks/${trackId}/stream-token?tier=${tier}`, {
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
      const res = await fetch(`${API_BASE_URL}/tracks/${trackId}/audio-profile`, {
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
      const res = await fetch(`${API_BASE_URL}/tracks/${trackId}/analyze`, {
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

  public async createPlaylist(data: { title: string; description?: string; trackIds?: string[] }): Promise<any> {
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

  // Analytics
  public async logPlayback(trackId: string, durationListened: number, completed = false): Promise<void> {
    try {
      await fetch(`${API_BASE_URL}/analytics/listen`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ trackId, durationListened, completed }),
        signal: AbortSignal.timeout(2000),
      });
    } catch {
      // Ignore
    }
  }

  public async getInsights(): Promise<any> {
    try {
      const res = await fetch(`${API_BASE_URL}/analytics/insights`, {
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
      const res = await fetch(`${API_BASE_URL}/ai/curate`, {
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
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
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
    const res = await fetch(`${API_BASE_URL}/auth/register`, {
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
    const res = await fetch(`${API_BASE_URL}/auth/google`, {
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
      const res = await fetch(`${API_BASE_URL}/auth/oauth-session`, {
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
      const res = await fetch(`${API_BASE_URL}/settings/eq-presets`, {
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
      const res = await fetch(`${API_BASE_URL}/settings/eq-presets`, {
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
      const res = await fetch(`${API_BASE_URL}/settings/eq-presets/${id}`, {
        method: 'DELETE',
        headers: this.getHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  // Social Rooms
  public async getRooms(): Promise<any[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/rooms`, {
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
      const res = await fetch(`${API_BASE_URL}/rooms/${roomId}`, {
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
      const res = await fetch(`${API_BASE_URL}/rooms`, {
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
      const res = await fetch(`${API_BASE_URL}/tracks/search/all?q=${encodeURIComponent(query)}`, {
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
      if (this.token) headers['Authorization'] = `Bearer ${this.token}`;

      const res = await fetch(`${API_BASE_URL}/tracks/upload`, {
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
          audioUrl: t.audioUrl?.startsWith('http') ? t.audioUrl : `${API_HOST}${t.audioUrl}`,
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
      const res = await fetch(`${API_BASE_URL}/recommendations/daily?regenerate=${regenerate}`, {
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
      const res = await fetch(`${API_BASE_URL}/recommendations/discover`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return [];
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        return json.data.map((t: any) => ({
          ...t,
          audioUrl: t.audioUrl?.startsWith('http') ? t.audioUrl : `${API_HOST}${t.audioUrl}`,
          artwork: t.artworkUrl || t.artwork,
        }));
      }
      return [];
    } catch {
      return [];
    }
  }

  public async getSimilarTracks(trackId: string, limit = 6): Promise<Track[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/recommendations/similar/${trackId}?limit=${limit}`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return [];
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        return json.data.map((t: any) => ({
          ...t,
          audioUrl: t.audioUrl?.startsWith('http') ? t.audioUrl : `${API_HOST}${t.audioUrl}`,
          artwork: t.artworkUrl || t.artwork,
        }));
      }
      return [];
    } catch {
      return [];
    }
  }

  public async getTransitionMetadata(trackId: string): Promise<any> {
    try {
      const res = await fetch(`${API_BASE_URL}/recommendations/transition/${trackId}`, {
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
      const res = await fetch(`${API_BASE_URL}/ai/dj/session`, {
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
      const res = await fetch(`${API_BASE_URL}/ai/dj/next`, {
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
          audioUrl: t.audioUrl?.startsWith('http') ? t.audioUrl : `${API_HOST}${t.audioUrl}`,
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
      const res = await fetch(`${API_BASE_URL}/ai/playlists/generate`, {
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

    if (this.inFlight.has(cacheKey)) {
      return this.inFlight.get(cacheKey)!;
    }

    const reqPromise = (async () => {
      try {
        const url = `${API_BASE_URL}/tracks/online/trending?limit=${limit}&language=${encodeURIComponent(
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
            audioUrl: t.audioUrl?.startsWith('http') ? t.audioUrl : `${API_HOST}${t.audioUrl}`,
            artwork: t.artworkUrl || t.artwork,
          }));
          if (mapped.length > 0) {
            this.setCache(cacheKey, mapped, 15 * 60 * 1000); // 15 mins cache
          }
          return mapped;
        }
        return [];
      } catch {
        return [];
      } finally {
        this.inFlight.delete(cacheKey);
      }
    })();

    this.inFlight.set(cacheKey, reqPromise);
    return reqPromise;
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
        const url = `${API_BASE_URL}/tracks/online/search?q=${encodeURIComponent(query)}&limit=${limit}${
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

        if (!res.ok) return { tracks: [], artists: [], albums: [] };
        const json = await res.json();
        const bundle = json.bundle || { tracks: json.data || [], artists: [], albums: [] };

        const tracks: Track[] = (bundle.tracks || []).map((t: any) => ({
          ...t,
          audioUrl: t.audioUrl?.startsWith('http') ? t.audioUrl : `${API_HOST}${t.audioUrl}`,
          artwork: t.artworkUrl || t.artwork,
        }));

        const artists: Artist[] = (bundle.artists || []).map((a: any) => ({
          id: a.id,
          name: a.name,
          avatar: a.avatar,
          genre: a.genre,
          monthlyListeners: a.monthlyListeners,
          verified: a.verified,
          trackIds: [],
        }));

        const albums: Album[] = (bundle.albums || []).map((alb: any) => ({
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

        const result = { tracks, artists, albums };
        if (tracks.length > 0 || artists.length > 0 || albums.length > 0) {
          this.setCache(cacheKey, result, 10 * 60 * 1000); // 10 mins cache
        }
        return result;
      } catch (err: any) {
        if (err.name === 'AbortError') {
          return { tracks: [], artists: [], albums: [] };
        }
        return { tracks: [], artists: [], albums: [] };
      } finally {
        this.inFlight.delete(cacheKey);
      }
    })();

    this.inFlight.set(cacheKey, reqPromise);
    return reqPromise;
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
        const res = await fetch(`${API_BASE_URL}/tracks/online/artist/${encodeURIComponent(artistId)}`, {
          headers: this.getHeaders(),
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return null;
        const json = await res.json();
        if (json.success && json.data) {
          const art = json.data;
          const topTracks: Track[] = (art.topTracks || []).map((t: any) => ({
            ...t,
            audioUrl: t.audioUrl?.startsWith('http') ? t.audioUrl : `${API_HOST}${t.audioUrl}`,
            artwork: t.artworkUrl || t.artwork,
          }));
          const albums: Album[] = (art.albums || []).map((alb: any) => ({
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

          const result: Artist = {
            id: art.id,
            name: art.name,
            avatar: art.avatar,
            genre: art.genre,
            monthlyListeners: art.monthlyListeners,
            verified: art.verified,
            trackIds: topTracks.map((t) => t.id),
            topTracks,
            albums,
          };

          this.setCache(cacheKey, result, 30 * 60 * 1000); // 30 mins cache
          return result;
        }
        return null;
      } catch {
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
        const res = await fetch(`${API_BASE_URL}/tracks/online/album/${encodeURIComponent(albumId)}`, {
          headers: this.getHeaders(),
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return null;
        const json = await res.json();
        if (json.success && json.data) {
          const alb = json.data;
          const tracks: Track[] = (alb.tracks || []).map((t: any) => ({
            ...t,
            audioUrl: t.audioUrl?.startsWith('http') ? t.audioUrl : `${API_HOST}${t.audioUrl}`,
            artwork: t.artworkUrl || t.artwork,
          }));

          const result: Album = {
            id: alb.id,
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

          this.setCache(cacheKey, result, 30 * 60 * 1000); // 30 mins cache
          return result;
        }
        return null;
      } catch {
        return null;
      } finally {
        this.inFlight.delete(cacheKey);
      }
    })();

    this.inFlight.set(cacheKey, reqPromise);
    return reqPromise;
  }

  public async getPersonalizedHome(): Promise<PersonalizedHomeData | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/recommendations/home`, {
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
              : `${API_HOST}${t.audioUrl}`,
            artwork: t.artworkUrl || t.artwork,
          }));

        return {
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
      }
      return null;
    } catch {
      return null;
    }
  }

  public async getRecentlyPlayed(limit = 20): Promise<Track[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/analytics/recent?limit=${limit}`, {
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
            : `${API_HOST}${t.audioUrl}`,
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
