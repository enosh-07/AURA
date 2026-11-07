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

// Retrieve environment variables across Vite, Next.js, and runtime environments
const getEnvVar = (keys: string[]): string => {
  if (typeof window !== 'undefined') {
    for (const key of keys) {
      const val = (import.meta as any).env?.[key];
      if (val) return val;
      const localVal = localStorage.getItem(`aura_${key.toLowerCase()}`);
      if (localVal) return localVal;
    }
  }
  return '';
};

export const getSupabaseUrl = (): string => {
  return (
    getEnvVar(['VITE_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL']) ||
    'https://your-project-id.supabase.co'
  );
};

export const getSupabaseAnonKey = (): string => {
  return (
    getEnvVar([
      'VITE_SUPABASE_PUBLISHABLE_KEY',
      'VITE_SUPABASE_ANON_KEY',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      'SUPABASE_ANON_KEY',
    ]) || 'your-anon-key-placeholder'
  );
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
  if (typeof window !== 'undefined') {
    if (url && url.trim()) {
      localStorage.setItem('aura_vite_supabase_url', url.trim());
    }
    if (anonKey && anonKey.trim()) {
      localStorage.setItem('aura_vite_supabase_anon_key', anonKey.trim());
    }
    supabase = createSupabaseInstance();
  }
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
    if (
      Boolean((window as any).Capacitor?.isNativePlatform?.()) ||
      (window as any).Capacitor?.getPlatform?.() === 'android' ||
      window.location?.protocol === 'capacitor:'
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
      const { generateOAuthState } = await import('../platform/oauthState');
      const isMobile = isNativeMobile() || Capacitor.isNativePlatform() || isCapacitor;
      const targetUrl = getOAuthRedirectUrl(redirectTo);
      const skipRedirect = isTauri || isMobile || targetUrl.startsWith('aura://');
      const state = generateOAuthState();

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
            state,
          },
        },
      });

      if (error) return { error };

      if (isTauri && data.url) {
        try {
          const { open } = await import('@tauri-apps/plugin-shell');
          await open(data.url);
        } catch (shellErr: any) {
          console.warn('Could not launch system browser via Tauri shell plugin, falling back to window.open:', shellErr);
          if (typeof window !== 'undefined') {
            window.open(data.url, '_blank');
          }
        }
      }

      return { url: data.url || undefined, error: null };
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

      // Enforce strict OAuth state validation
      const candidateState = searchParams.get('state');
      const stateValidation = validateAndConsumeOAuthState(candidateState);
      if (!stateValidation.valid) {
        return {
          session: null,
          error: new Error(`OAuth validation failed: ${stateValidation.reason}`),
        };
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

      // Implicit token flow
      const accessToken = searchParams.get('access_token');
      const refreshToken = searchParams.get('refresh_token');
      if (accessToken && refreshToken) {
        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (error) return { session: null, error };
        return { session: data.session, error: null };
      }

      // If no explicit tokens or code in params, query Supabase current session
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
};

