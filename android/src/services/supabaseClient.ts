/**
 * AURA Supabase Client — Browser, Desktop & Mobile Runtime
 *
 * Provides:
 * 1. Supabase Auth (Email/Password, OAuth, Password Reset, Session Recovery)
 * 2. Supabase Realtime (Synchronized Listening Rooms, Device Playback Sync, Presence)
 * 3. PostgreSQL Database access protected by Row Level Security (RLS)
 *
 * Safe degradation: If Supabase credentials are not yet configured in .env,
 * this client gracefully operates in fallback mode without crashing.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';

let _configuredUrl: string | null = null;
let _configuredAnonKey: string | null = null;

// Retrieve environment variables — env vars only, with safe dynamic configuration support.
const getEnvVar = (keys: string[]): string => {
  for (const key of keys) {
    const val = (import.meta as any).env?.[key];
    if (val) return val;
  }
  return '';
};

export const getSupabaseUrl = (): string => {
  if (_configuredUrl) return _configuredUrl;
  const envVal = getEnvVar(['VITE_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL']);
  if (envVal) return envVal;
  if (typeof window !== 'undefined') {
    try {
      const localVal = localStorage.getItem('aura_vite_supabase_url');
      if (localVal) return localVal;
    } catch {}
  }
  return 'https://your-project-id.supabase.co';
};

export const getSupabaseAnonKey = (): string => {
  if (_configuredAnonKey) return _configuredAnonKey;
  const envVal = getEnvVar([
    'VITE_SUPABASE_PUBLISHABLE_KEY',
    'VITE_SUPABASE_ANON_KEY',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'SUPABASE_ANON_KEY',
  ]);
  if (envVal) return envVal;
  if (typeof window !== 'undefined') {
    try {
      const localVal = localStorage.getItem('aura_vite_supabase_anon_key');
      if (localVal) return localVal;
    } catch {}
  }
  return 'your-anon-key-placeholder';
};

export const isSupabaseConfigured = (): boolean => {
  const url = getSupabaseUrl();
  const key = getSupabaseAnonKey();
  return (
    Boolean(url) &&
    !url.includes('your-project-id') &&
    Boolean(key) &&
    !key.includes('placeholder')
  );
};

export interface SupabaseConfigStatus {
  isConfigured: boolean;
  hasUrl: boolean;
  hasKey: boolean;
  urlDomain: string | null;
}

export const getSupabaseConfigStatus = (): SupabaseConfigStatus => {
  let domain: string | null = null;
  const url = getSupabaseUrl();
  const key = getSupabaseAnonKey();
  try {
    if (url && !url.includes('your-project-id')) {
      domain = new URL(url).hostname;
    }
  } catch {}

  return {
    isConfigured: isSupabaseConfigured(),
    hasUrl: Boolean(url) && !url.includes('your-project-id'),
    hasKey: Boolean(key) && !key.includes('placeholder'),
    urlDomain: domain,
  };
};

function createSupabaseInstance(): SupabaseClient {
  return createClient(getSupabaseUrl(), getSupabaseAnonKey(), {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
    },
    realtime: {
      params: {
        eventsPerSecond: 20,
      },
    },
  });
}

// Create client instance with resilient options
export let supabase: SupabaseClient = createSupabaseInstance();

// Cache processed OAuth authorization codes to prevent duplicate PKCE redemption
const _processedOAuthCodes = new Set<string>();

/**
 * Configure or update Supabase credentials dynamically at runtime
 */
export const configureSupabase = (url: string, anonKey: string): void => {
  if (url && url.trim()) {
    _configuredUrl = url.trim();
  }
  if (anonKey && anonKey.trim()) {
    _configuredAnonKey = anonKey.trim();
  }
  // In development mode only, cache to localStorage for testing hot-reloads
  if ((import.meta as any).env?.DEV && typeof window !== 'undefined') {
    if (url && url.trim()) {
      localStorage.setItem('aura_vite_supabase_url', url.trim());
    }
    if (anonKey && anonKey.trim()) {
      localStorage.setItem('aura_vite_supabase_anon_key', anonKey.trim());
    }
  }
  supabase = createSupabaseInstance();
};

/**
 * Resolves the platform-correct OAuth redirect URL:
 * - Native Android / iOS (Capacitor): ALWAYS 'aura://auth/callback'.
 *   CRITICAL: Under NO circumstances allows localhost:3000, 127.0.0.1, or unmapped http:// origins on mobile runtime!
 * - Desktop (Tauri): 'aura://auth/callback'
 * - Web Browser Development: `${window.location.origin}/auth/callback`
 */
export function getOAuthRedirectUrl(explicitRedirect?: string): string {
  let isMobileNative = false;
  try {
    isMobileNative =
      Capacitor.isNativePlatform() ||
      Capacitor.getPlatform() === 'android' ||
      Capacitor.getPlatform() === 'ios';
  } catch {
    isMobileNative = false;
  }

  if (typeof window !== 'undefined' && !isMobileNative) {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const isMobileWebViewLocalhost =
      window.location?.hostname === 'localhost' && /Android|iPhone|iPad|Mobile|wv\)/i.test(ua);
    if (
      Boolean((window as any).Capacitor?.isNativePlatform?.()) ||
      (window as any).Capacitor?.getPlatform?.() === 'android' ||
      (window as any).Capacitor?.getPlatform?.() === 'ios' ||
      'Capacitor' in window ||
      window.location?.protocol === 'capacitor:' ||
      isMobileWebViewLocalhost
    ) {
      isMobileNative = true;
    }
  }

  // If explicit redirect provided
  if (explicitRedirect && explicitRedirect.trim()) {
    const trimmed = explicitRedirect.trim();
    if (isMobileNative) {
      if (trimmed.includes('localhost') || trimmed.includes('127.0.0.1') || !trimmed.startsWith('aura://')) {
        console.warn(`[OAuth] Disallowing mobile redirect to localhost (${trimmed}). Enforcing aura://auth/callback`);
        return 'aura://auth/callback';
      }
    }
    return trimmed;
  }

  // Native mobile runtime ALWAYS enforces aura://auth/callback
  if (isMobileNative) {
    return 'aura://auth/callback';
  }

  // Desktop Tauri
  if (typeof window !== 'undefined' && ('__TAURI__' in window || '__TAURI_INTERNALS__' in window)) {
    return 'aura://auth/callback';
  }

  // Web Browser runtime
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/auth/callback`;
  }

  return 'aura://auth/callback';
}

// ==============================================================================
// AUTHENTICATION WRAPPERS
// ==============================================================================

export interface SupabaseAuthResult {
  user: any | null;
  session: any | null;
  error: Error | null;
}

export const supabaseAuth = {
  /**
   * Register with email and password
   */
  async signUp(email: string, password: string, name: string): Promise<SupabaseAuthResult> {
    if (!isSupabaseConfigured()) {
      return { user: null, session: null, error: new Error('Supabase is not configured yet.') };
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          name,
          full_name: name,
        },
      },
    });

    if (error) return { user: null, session: null, error };
    return { user: data.user, session: data.session, error: null };
  },

  /**
   * Send 6-digit One-Time Passcode (OTP) to the user's email address
   */
  async sendEmailOtp(email: string, name?: string): Promise<{ error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { error: new Error('Cloud authentication is not configured yet.') };
    }
    const cleanEmail = email.trim().toLowerCase();
    const { error } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: {
        shouldCreateUser: true,
        data: name?.trim()
          ? { name: name.trim(), full_name: name.trim() }
          : undefined,
      },
    });
    return { error };
  },

  /**
   * Verify 6-digit Email OTP code directly inside the app (no external localhost redirect)
   */
  async verifyEmailOtp(email: string, token: string): Promise<SupabaseAuthResult> {
    if (!isSupabaseConfigured()) {
      return { user: null, session: null, error: new Error('Cloud authentication is not configured yet.') };
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanToken = token.trim().replace(/\s+/g, '');

    // Try standard 'email' OTP verification first, fallback to 'signup' / 'magiclink' if needed
    let res = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanToken,
      type: 'email',
    });

    if (res.error && /expired|invalid|token/i.test(res.error.message || '')) {
      const alt = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: 'signup',
      });
      if (!alt.error && alt.data?.session) {
        res = alt;
      }
    }

    if (res.error) return { user: null, session: null, error: res.error };
    return { user: res.data.user, session: res.data.session, error: null };
  },

  /**
   * Sign in with email and password
   */
  async signInWithPassword(email: string, password: string): Promise<SupabaseAuthResult> {
    if (!isSupabaseConfigured()) {
      return { user: null, session: null, error: new Error('Supabase is not configured yet.') };
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) return { user: null, session: null, error };
    return { user: data.user, session: data.session, error: null };
  },

  /**
   * Trigger Google OAuth login with platform awareness:
   * - Native Mobile (Capacitor): opens external browser / Chrome Custom Tab via @capacitor/browser, redirects to aura://auth/callback
   * - Desktop (Tauri): opens default browser via @tauri-apps/plugin-shell, redirects to aura://auth/callback
   * - Web: standard browser redirect
   */
  async signInWithGoogle(redirectTo?: string): Promise<{ url?: string; error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { error: new Error('Supabase is not configured yet. Please configure your Supabase URL and Anon Key.') };
    }

    try {
      const { isTauri, isCapacitor, isNativeMobile } = await import('../platform/platform');
      const isMobile = isNativeMobile() || Capacitor.isNativePlatform() || isCapacitor;
      const targetUrl = getOAuthRedirectUrl(redirectTo);
      const skipRedirect = isTauri || isMobile || targetUrl.startsWith('aura://');

      // In Tauri desktop and Native Android/iOS, skipBrowserRedirect: true allows Supabase
      // to generate the OAuth URL so we can open it in the secure external browser (Chrome Custom Tabs).
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: targetUrl,
          skipBrowserRedirect: skipRedirect,
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      });

      if (error) return { error };

      let resolvedAuthUrl = data.url || undefined;
      if (resolvedAuthUrl && (isTauri || isMobile || targetUrl.startsWith('aura://'))) {
        try {
          const parsedUrl = new URL(resolvedAuthUrl);
          const currentRedirect = parsedUrl.searchParams.get('redirect_to') || '';
          if (!currentRedirect.startsWith('aura://')) {
            parsedUrl.searchParams.set('redirect_to', targetUrl);
            resolvedAuthUrl = parsedUrl.toString();
          }
        } catch {}
      }

      if (isTauri && resolvedAuthUrl) {
        try {
          const { open } = await import('@tauri-apps/plugin-shell');
          await open(resolvedAuthUrl);
        } catch (shellErr: any) {
          console.warn('Could not launch system browser via Tauri shell plugin, falling back to window.open:', shellErr);
          if (typeof window !== 'undefined') {
            window.open(resolvedAuthUrl, '_blank');
          }
        }
      }

      return { url: resolvedAuthUrl, error: null };
    } catch (err: any) {
      return { error: err instanceof Error ? err : new Error(String(err)) };
    }
  },

  /**
   * Handles deep-link or redirect OAuth callback parameters
   * Supports both PKCE auth code flow and access token fragment flow
   * Includes code deduplication and cancellation handling
   */
  async handleOAuthCallback(params: URLSearchParams | string): Promise<{ session: any | null; error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { session: null, error: new Error('Supabase is not configured.') };
    }

    try {
      const { validateAndConsumeOAuthState, clearOAuthState } = await import('../platform/oauthState');
      let searchParams: URLSearchParams;
      if (typeof params === 'string') {
        const hashOrQuery = params.includes('#')
          ? params.split('#')[1]
          : params.includes('?')
          ? params.split('?')[1]
          : params;
        searchParams = new URLSearchParams(hashOrQuery);
      } else {
        searchParams = params;
      }

      // Check for error parameters from OAuth provider (e.g. user cancelled or denied access)
      const errorParam = searchParams.get('error_description') || searchParams.get('error');
      if (errorParam) {
        clearOAuthState();
        const isCancelled =
          errorParam.toLowerCase().includes('access_denied') ||
          errorParam.toLowerCase().includes('cancelled') ||
          errorParam.toLowerCase().includes('canceled');
        return {
          session: null,
          error: new Error(isCancelled ? 'Google sign-in was cancelled.' : errorParam),
        };
      }

      // Enforce OAuth state validation when state is returned or in non-PKCE flows;
      // for Supabase PKCE callbacks (?code=...), Supabase binds CSRF protection via internal state + code_verifier.
      const candidateState = searchParams.get('state');
      const hasPkceCode = Boolean(searchParams.get('code'));
      if (candidateState || !hasPkceCode) {
        const stateValidation = validateAndConsumeOAuthState(candidateState);
        if (!stateValidation.valid) {
          return {
            session: null,
            error: new Error(`OAuth validation failed: ${stateValidation.reason}`),
          };
        }
      } else {
        clearOAuthState();
      }

      // PKCE flow with authorization code
      const code = searchParams.get('code');
      if (code) {
        if (_processedOAuthCodes.has(code)) {
          // Prevent duplicate exchange error for already consumed code; return existing session
          const { data } = await supabase.auth.getSession();
          return { session: data.session, error: null };
        }

        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          // If code was already exchanged by concurrent event, check if session is active
          if (
            error.message?.includes('already been consumed') ||
            error.message?.includes('both auth code')
          ) {
            const { data: currentSession } = await supabase.auth.getSession();
            if (currentSession?.session) {
              _processedOAuthCodes.add(code);
              return { session: currentSession.session, error: null };
            }
          }
          return { session: null, error };
        }
        _processedOAuthCodes.add(code);
        return { session: data.session, error: null };
      }

      // Handle access_token & refresh_token parameters safely
      const accessToken = searchParams.get('access_token');
      const refreshToken = searchParams.get('refresh_token');
      if (accessToken && refreshToken) {
        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (!error && data?.session) {
          return { session: data.session, error: null };
        }
      }

      // If no PKCE code or tokens present, fall back to current session check.
      const { data } = await supabase.auth.getSession();
      return { session: data.session, error: null };
    } catch (err: any) {
      return { session: null, error: err instanceof Error ? err : new Error(String(err)) };
    }
  },

  /**
   * Request password recovery / reset email via Resend / Supabase Auth
   */
  async resetPasswordForEmail(email: string, redirectTo?: string): Promise<{ error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { error: new Error('Supabase is not configured yet.') };
    }

    const targetUrl = getOAuthRedirectUrl(redirectTo);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: targetUrl,
    });

    return { error };
  },

  /**
   * Sign out and clear stored session
   */
  async signOut(): Promise<{ error: Error | null }> {
    if (!isSupabaseConfigured()) return { error: null };
    const { error } = await supabase.auth.signOut();
    return { error };
  },

  /**
   * Get current session
   */
  async getSession() {
    if (!isSupabaseConfigured()) return null;
    const { data } = await supabase.auth.getSession();
    return data.session;
  },

  /**
   * Listen to auth state changes
   */
  onAuthStateChange(callback: (event: string, session: any) => void) {
    if (!isSupabaseConfigured()) {
      return { unsubscribe: () => {} };
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange(callback);
    return subscription;
  },
};

// ==============================================================================
// REALTIME LISTENING ROOMS & SYNCHRONIZATION
// ==============================================================================

export interface RoomSyncEvent {
  isPlaying: boolean;
  currentTime: number;
  trackId: string;
  senderId: string;
  timestamp: number;
}

export class SupabaseRealtimeService {
  private activeChannels: Map<string, any> = new Map();

  /**
   * Joins a Social Listening Room using Supabase Realtime Broadcast & Presence
   */
  public joinRoom(
    roomId: string,
    user: { id: string; name: string; avatarUrl?: string },
    callbacks: {
      onPlaybackSync: (event: RoomSyncEvent) => void;
      onChatMessage: (message: { id: string; userId: string; userName: string; text: string; timestamp: string }) => void;
      onPresenceChange?: (participants: any[]) => void;
    }
  ) {
    if (!isSupabaseConfigured()) {
      console.warn('⚡ Realtime: Supabase not configured. Operating in local mode.');
      return () => {};
    }

    const channelName = `room:${roomId}`;
    this.leaveRoom(roomId); // Clean up any existing channel

    const channel = supabase.channel(channelName, {
      config: {
        presence: { key: user.id },
        broadcast: { ack: false, self: false },
      },
    });

    // 1. Listen for playback sync events (host_play, host_pause, host_seek)
    channel.on('broadcast', { event: 'playback_sync' }, ({ payload }) => {
      callbacks.onPlaybackSync(payload);
    });

    // 2. Listen for live room chat messages
    channel.on('broadcast', { event: 'chat_message' }, ({ payload }) => {
      callbacks.onChatMessage(payload);
    });

    // 3. Track participant presence
    channel.on('presence', { event: 'sync' }, () => {
      if (callbacks.onPresenceChange) {
        const presenceState = channel.presenceState();
        const participants = Object.values(presenceState).flat();
        callbacks.onPresenceChange(participants);
      }
    });

    channel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({
          id: user.id,
          name: user.name,
          avatar: user.avatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=120',
          joinedAt: new Date().toISOString(),
        });
      }
    });

    this.activeChannels.set(roomId, channel);

    // Return cleanup function
    return () => this.leaveRoom(roomId);
  }

  /**
   * Broadcasts a playback state update to room participants
   */
  public broadcastPlayback(roomId: string, syncData: Omit<RoomSyncEvent, 'timestamp'>) {
    const channel = this.activeChannels.get(roomId);
    if (!channel) return;

    channel.send({
      type: 'broadcast',
      event: 'playback_sync',
      payload: {
        ...syncData,
        timestamp: Date.now(),
      },
    });
  }

  /**
   * Broadcasts a chat message to room participants
   */
  public broadcastChatMessage(roomId: string, message: { id: string; userId: string; userName: string; text: string }) {
    const channel = this.activeChannels.get(roomId);
    if (!channel) return;

    channel.send({
      type: 'broadcast',
      event: 'chat_message',
      payload: {
        ...message,
        timestamp: new Date().toISOString(),
      },
    });
  }

  /**
   * Leaves room and unsubscribes from channel
   */
  public leaveRoom(roomId: string) {
    const channel = this.activeChannels.get(roomId);
    if (channel) {
      supabase.removeChannel(channel);
      this.activeChannels.delete(roomId);
    }
  }
}

export const realtimeService = new SupabaseRealtimeService();

export interface CloudLibrarySnapshot {
  likedTracks: any[];
  playlists: any[];
  updatedAt: number;
}

function compactTrackForCloud(t: any) {
  return {
    id: t.id,
    title: t.title || 'Unknown Title',
    artist: t.artist || 'Unknown Artist',
    album: t.album || '',
    artwork: t.artwork || t.artworkUrl || '',
    audioUrl: t.audioUrl || t.streamUrl || '',
    duration: Number(t.duration) || 180,
    genre: t.genre || '',
    language: t.language || '',
    isOnline: Boolean(t.isOnline ?? !String(t.id || '').startsWith('local-')),
  };
}

export const supabaseLikesService = {
  async syncLike(userId: string, trackId: string, liked: boolean): Promise<boolean> {
    if (!isSupabaseConfigured()) return false;
    try {
      if (liked) {
        const { error } = await supabase
          .from('user_liked_tracks')
          .upsert({ user_id: userId, track_id: trackId }, { onConflict: 'user_id,track_id' });
        return !error;
      } else {
        const { error } = await supabase
          .from('user_liked_tracks')
          .delete()
          .match({ user_id: userId, track_id: trackId });
        return !error;
      }
    } catch {
      return false;
    }
  },

  async getLikedTrackIds(userId: string): Promise<string[]> {
    if (!isSupabaseConfigured()) return [];
    try {
      const { data, error } = await supabase
        .from('user_liked_tracks')
        .select('track_id')
        .eq('user_id', userId);
      if (error || !data) return [];
      return data.map((r: any) => r.track_id);
    } catch {
      return [];
    }
  },

  async syncCloudLibrarySnapshot(likedTracks: any[], playlists: any[]): Promise<boolean> {
    if (!isSupabaseConfigured()) return false;
    try {
      const snapshot: CloudLibrarySnapshot = {
        likedTracks: (likedTracks || []).slice(0, 120).map(compactTrackForCloud),
        playlists: (playlists || []).slice(0, 30).map((pl) => ({
          id: pl.id,
          title: pl.title,
          description: pl.description || '',
          coverUrl: pl.coverUrl || '',
          trackIds: Array.isArray(pl.trackIds) ? pl.trackIds.slice(0, 100) : [],
          createdAt: pl.createdAt,
        })),
        updatedAt: Date.now(),
      };
      const { error } = await supabase.auth.updateUser({
        data: { aura_cloud_library: snapshot },
      });
      return !error;
    } catch {
      return false;
    }
  },

  async getCloudLibrarySnapshot(): Promise<CloudLibrarySnapshot | null> {
    if (!isSupabaseConfigured()) return null;
    try {
      const { data } = await supabase.auth.getUser();
      const raw = data?.user?.user_metadata?.aura_cloud_library;
      if (raw && typeof raw === 'object') {
        return {
          likedTracks: Array.isArray(raw.likedTracks) ? raw.likedTracks : [],
          playlists: Array.isArray(raw.playlists) ? raw.playlists : [],
          updatedAt: Number(raw.updatedAt) || 0,
        };
      }
      return null;
    } catch {
      return null;
    }
  },
};

