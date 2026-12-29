import { describe, it, expect, vi, beforeEach } from 'vitest';

// Setup mock window & localStorage before importing client
const storageStore = new Map<string, string>();
const mockLocalStorage = {
  getItem: vi.fn((key: string) => storageStore.get(key) || null),
  setItem: vi.fn((key: string, val: string) => storageStore.set(key, val)),
  removeItem: vi.fn((key: string) => storageStore.delete(key)),
  clear: vi.fn(() => storageStore.clear()),
};

(globalThis as any).window = {
  location: {
    origin: 'http://localhost',
    href: 'http://localhost',
  },
  localStorage: mockLocalStorage,
};
(globalThis as any).localStorage = mockLocalStorage;

(import.meta as any).env = {
  ...((import.meta as any).env || {}),
  VITE_SUPABASE_URL: 'https://aura-test-project.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'aura-anon-key-test-production-ready-123',
};

import { parseDeepLink, addDeepLinkHandler } from '../src/platform/deepLinks';
import {
  supabaseAuth,
  supabase,
  configureSupabase,
  isSupabaseConfigured,
  getOAuthRedirectUrl,
} from '../src/services/supabaseClient';

describe('AURA Mobile — Google Sign-In & Supabase OAuth Flow Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storageStore.clear();
    // Pre-populate mock localStorage with valid Supabase test credentials
    storageStore.set('aura_vite_supabase_url', 'https://aura-test-project.supabase.co');
    storageStore.set('aura_vite_supabase_anon_key', 'aura-anon-key-test-production-ready-123');
    configureSupabase('https://aura-test-project.supabase.co', 'aura-anon-key-test-production-ready-123');
  });

  describe('Deep Link Parser for OAuth Callbacks', () => {
    it('parses PKCE authorization code callback from aura://auth/callback?code=...', () => {
      const url = 'aura://auth/callback?code=pkce_code_12345&state=state_abc';
      const route = parseDeepLink(url);
      expect(route.type).toBe('oauth-callback');
      if (route.type === 'oauth-callback') {
        expect(route.params.get('code')).toBe('pkce_code_12345');
        expect(route.params.get('state')).toBe('state_abc');
      }
    });

    it('parses legacy token callback from aura://oauth/callback#access_token=...', () => {
      const url = 'aura://oauth/callback#access_token=mock_jwt_token&refresh_token=mock_refresh_token&expires_in=3600';
      const route = parseDeepLink(url);
      expect(route.type).toBe('oauth-callback');
      if (route.type === 'oauth-callback') {
        expect(route.params.get('access_token')).toBe('mock_jwt_token');
        expect(route.params.get('refresh_token')).toBe('mock_refresh_token');
      }
    });

    it('safely handles mixed query and hash fragment parameters', () => {
      const url = 'aura://auth/callback?code=pkce_code_999#state=state_xyz&scope=email';
      const route = parseDeepLink(url);
      expect(route.type).toBe('oauth-callback');
      if (route.type === 'oauth-callback') {
        expect(route.params.get('code')).toBe('pkce_code_999');
        expect(route.params.get('state')).toBe('state_xyz');
        expect(route.params.get('scope')).toBe('email');
      }
    });

    it('safely captures provider error parameters (e.g. user cancellation)', () => {
      const url = 'aura://auth/callback?error=access_denied&error_description=The+user+denied+access';
      const route = parseDeepLink(url);
      expect(route.type).toBe('oauth-callback');
      if (route.type === 'oauth-callback') {
        expect(route.params.get('error')).toBe('access_denied');
        expect(route.params.get('error_description')).toBe('The user denied access');
      }
    });
  });

  describe('Supabase handleOAuthCallback Execution & Deduplication', () => {
    it('verifies that isSupabaseConfigured() detects valid credentials', () => {
      expect(isSupabaseConfigured()).toBe(true);
    });

    it('handles user cancellation gracefully without uncaught exceptions', async () => {
      vi.spyOn(supabase.auth, 'exchangeCodeForSession').mockImplementation(vi.fn());

      const params = new URLSearchParams('error=access_denied&error_description=User+cancelled+Google+sign-in');
      const result = await supabaseAuth.handleOAuthCallback(params);

      expect(result.session).toBeNull();
      expect(result.error).not.toBeNull();
      expect(result.error?.message).toContain('cancelled');
    });

    it('exchanges PKCE authorization code for session via supabase.auth.exchangeCodeForSession', async () => {
      const mockSession = {
        access_token: 'valid_access_token_123',
        refresh_token: 'valid_refresh_token_456',
        user: { id: 'usr_test_1', email: 'aura@example.com' },
      };

      const exchangeSpy = vi.spyOn(supabase.auth, 'exchangeCodeForSession').mockResolvedValueOnce({
        data: { session: mockSession as any, user: mockSession.user as any },
        error: null,
      });

      const params = new URLSearchParams('code=test_code_exchange_once');
      const result = await supabaseAuth.handleOAuthCallback(params);

      expect(exchangeSpy).toHaveBeenCalledWith('test_code_exchange_once');
      expect(result.session).toEqual(mockSession);
      expect(result.error).toBeNull();
    });

    it('prevents duplicate callback execution on already-consumed codes', async () => {
      const mockSession = {
        access_token: 'valid_access_token_123',
        refresh_token: 'valid_refresh_token_456',
        user: { id: 'usr_test_1', email: 'aura@example.com' },
      };

      const exchangeSpy = vi.spyOn(supabase.auth, 'exchangeCodeForSession').mockResolvedValueOnce({
        data: { session: mockSession as any, user: mockSession.user as any },
        error: null,
      });
      const getSessionSpy = vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
        data: { session: mockSession as any },
        error: null,
      });

      const uniqueCode = 'test_code_prevent_dup_' + Date.now();
      const params = new URLSearchParams(`code=${uniqueCode}`);

      // First execution
      const result1 = await supabaseAuth.handleOAuthCallback(params);
      expect(exchangeSpy).toHaveBeenCalledTimes(1);
      expect(result1.session).toEqual(mockSession);

      // Second execution with identical code
      const result2 = await supabaseAuth.handleOAuthCallback(params);
      // exchangeCodeForSession should NOT be called again
      expect(exchangeSpy).toHaveBeenCalledTimes(1);
      expect(getSessionSpy).toHaveBeenCalled();
      expect(result2.session).toEqual(mockSession);
      expect(result2.error).toBeNull();
    });

    it('handles implicit access_token & refresh_token parameters safely', async () => {
      const mockSession = {
        access_token: 'direct_token_abc',
        refresh_token: 'direct_refresh_xyz',
        user: { id: 'usr_implicit', email: 'implicit@aura.app' },
      };

      const setSessionSpy = vi.spyOn(supabase.auth, 'setSession').mockResolvedValueOnce({
        data: { session: mockSession as any, user: mockSession.user as any },
        error: null,
      });

      const params = new URLSearchParams('access_token=direct_token_abc&refresh_token=direct_refresh_xyz');
      const result = await supabaseAuth.handleOAuthCallback(params);

      expect(setSessionSpy).toHaveBeenCalledWith({
        access_token: 'direct_token_abc',
        refresh_token: 'direct_refresh_xyz',
      });
      expect(result.session).toEqual(mockSession);
    });
  });

  describe('Runtime Dynamic Configuration', () => {
    it('persists dynamic Supabase configuration to localStorage without breaking', () => {
      configureSupabase('https://custom-project.supabase.co', 'custom-anon-key-xyz');
      expect(mockLocalStorage.setItem).toHaveBeenCalledWith(
        'aura_vite_supabase_url',
        'https://custom-project.supabase.co'
      );
      expect(mockLocalStorage.setItem).toHaveBeenCalledWith(
        'aura_vite_supabase_anon_key',
        'custom-anon-key-xyz'
      );
    });
  });

  describe('Strict Anti-Regression: Mobile Localhost Redirect Prevention', () => {
    it('never resolves Android production redirect to localhost:3000 or 127.0.0.1', () => {
      // Simulate Capacitor environment on window
      (globalThis as any).window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
      };

      const defaultUrl = getOAuthRedirectUrl();
      expect(defaultUrl).toBe('aura://auth/callback');
      expect(defaultUrl).not.toContain('localhost');
      expect(defaultUrl).not.toContain('127.0.0.1');
      expect(defaultUrl).not.toContain('3000');
    });

    it('strictly rejects any explicit localhost:3000 redirect on mobile and enforces aura://auth/callback', () => {
      (globalThis as any).window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
      };

      // Even if a buggy caller passes localhost:3000 explicitly:
      const attemptedBuggyRedirect = getOAuthRedirectUrl('http://localhost:3000');
      expect(attemptedBuggyRedirect).toBe('aura://auth/callback');

      const attemptedLocalhostCallback = getOAuthRedirectUrl('http://localhost:3000/auth/callback');
      expect(attemptedLocalhostCallback).toBe('aura://auth/callback');

      const attemptedIpRedirect = getOAuthRedirectUrl('http://127.0.0.1:3000/auth/callback');
      expect(attemptedIpRedirect).toBe('aura://auth/callback');
    });

    it('preserves valid custom deep link redirects on mobile', () => {
      (globalThis as any).window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
      };

      const validCustom = getOAuthRedirectUrl('aura://oauth/callback');
      expect(validCustom).toBe('aura://oauth/callback');
    });
  });

  describe('Supabase signInWithGoogle Native Mobile Architecture', () => {
    it('initiates OAuth with aura://auth/callback redirect and skipBrowserRedirect', async () => {
      (globalThis as any).window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
      };

      const signInSpy = vi.spyOn(supabase.auth, 'signInWithOAuth').mockResolvedValueOnce({
        data: {
          provider: 'google',
          url: 'https://aura-test-project.supabase.co/auth/v1/authorize?provider=google&redirect_to=aura%3A%2F%2Fauth%2Fcallback',
        },
        error: null,
      });

      const result = await supabaseAuth.signInWithGoogle();

      expect(signInSpy).toHaveBeenCalledWith({
        provider: 'google',
        options: expect.objectContaining({
          redirectTo: 'aura://auth/callback',
          skipBrowserRedirect: true,
          queryParams: expect.objectContaining({
            access_type: 'offline',
            prompt: 'consent',
          }),
        }),
      });
      expect(result.error).toBeNull();
      expect(result.url).toContain('https://aura-test-project.supabase.co/auth/v1/authorize');
      expect(result.url).not.toContain('localhost%3A3000');
    });

    it('rewrites redirect_to back to aura://auth/callback if returned OAuth URL contains localhost', async () => {
      (globalThis as any).window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
      };

      vi.spyOn(supabase.auth, 'signInWithOAuth').mockResolvedValueOnce({
        data: {
          provider: 'google',
          url: 'https://aura-test-project.supabase.co/auth/v1/authorize?provider=google&redirect_to=http%3A%2F%2Flocalhost%3A3000%2F',
        },
        error: null,
      });

      const result = await supabaseAuth.signInWithGoogle();
      expect(result.error).toBeNull();
      expect(result.url).toContain('redirect_to=aura%3A%2F%2Fauth%2Fcallback');
      expect(result.url).not.toContain('localhost');
    });
  });
});
