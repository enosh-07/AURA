import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';

// Setup mock window & localStorage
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
    hostname: 'localhost',
  },
  localStorage: mockLocalStorage,
  sessionStorage: mockLocalStorage,
};
(globalThis as any).localStorage = mockLocalStorage;
(globalThis as any).sessionStorage = mockLocalStorage;

import { apiClient } from '../src/services/apiClient';
import { useBackendDiagnosticsStore } from '../src/stores/useBackendDiagnosticsStore';
import { useDeviceStore } from '../src/stores/useDeviceStore';
import { aiCompanionService } from '../src/services/aiCompanion';
import { parseDeepLink } from '../src/platform/deepLinks';
import {
  generateOAuthState,
  validateAndConsumeOAuthState,
  clearOAuthState,
  hasActiveOAuthState,
} from '../src/platform/oauthState';

describe('AURA Mobile — Security Remediation Sprint 1 Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storageStore.clear();
    useBackendDiagnosticsStore.setState({
      apiUrl: 'http://127.0.0.1:4000/api/v1',
      loopbackToken: 'test-loopback-token-12345',
    });
  });

  // =========================================================================
  // 1. Loopback Micro-Server Remediation (AuraEmbeddedServer.java)
  // =========================================================================
  describe('1. Loopback Micro-Server Security Invariants', () => {
    it('verifies that apiClient attaches X-Aura-Loopback-Token when contacting loopback', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: [] }),
      } as Response);

      await apiClient.getTracks();

      expect(fetchSpy).toHaveBeenCalled();
      const lastCall = fetchSpy.mock.calls[0];
      const requestOptions = lastCall[1] as RequestInit;
      const headers = requestOptions.headers as Record<string, string>;

      expect(headers['X-Aura-Loopback-Token']).toBe('test-loopback-token-12345');
      fetchSpy.mockRestore();
    });

    it('verifies that AuraEmbeddedServer.java source code eliminates wildcard CORS and implements token authentication', () => {
      const serverJavaPath = path.resolve(__dirname, '../android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java');
      const serverJavaSource = fs.readFileSync(serverJavaPath, 'utf8');

      // Invariant 1: No unrestricted wildcard Access-Control-Allow-Origin: *
      expect(serverJavaSource).not.toContain('header.append("Access-Control-Allow-Origin: *\\r\\n");');

      // Invariant 2: Dynamic origin reflection with Vary: Origin only for allowed origins
      expect(serverJavaSource).toContain('if (origin != null && isAllowedOrigin(origin))');
      expect(serverJavaSource).toContain('header.append("Access-Control-Allow-Origin: ").append(origin)');
      expect(serverJavaSource).toContain('header.append("Vary: Origin\\r\\n");');

      // Invariant 3: Sec-Fetch-Site cross-site rejection
      expect(serverJavaSource).toContain('cross-site');
      expect(serverJavaSource).toContain('Cross-site requests are rejected');

      // Invariant 4: Token validation for sensitive endpoints
      expect(serverJavaSource).toContain('X-Aura-Loopback-Token');
      expect(serverJavaSource).toContain('isValidLoopbackToken');
      expect(serverJavaSource).toContain('MessageDigest.isEqual');

      // Invariant 5: Payload limit enforcement (1MB)
      expect(serverJavaSource).toContain('1048576');
      expect(serverJavaSource).toContain('Payload exceeds maximum permitted size of 1MB');
    });
  });

  // =========================================================================
  // 2. Android Network Security Configuration (network_security_config.xml)
  // =========================================================================
  describe('2. Android Network Security Config Invariants', () => {
    it('verifies that global cleartext is disabled and user CAs are restricted to debug-overrides', () => {
      const netSecPath = path.resolve(__dirname, '../android/app/src/main/res/xml/network_security_config.xml');
      const netSecSource = fs.readFileSync(netSecPath, 'utf8');

      // Invariant 1: base-config has cleartextTrafficPermitted="false"
      expect(netSecSource).toContain('<base-config cleartextTrafficPermitted="false">');

      // Invariant 2: base-config trust-anchors contains ONLY system certificates
      expect(netSecSource).toContain('<certificates src="system" />');
      const baseConfigBlock = netSecSource.match(/<base-config[\s\S]*?<\/base-config>/)?.[0] || '';
      expect(baseConfigBlock).not.toContain('<certificates src="user" />');

      // Invariant 3: Cleartext domain-config is strictly narrow (127.0.0.1, localhost, 10.0.2.2)
      expect(netSecSource).toContain('<domain includeSubdomains="false">127.0.0.1</domain>');
      expect(netSecSource).toContain('<domain includeSubdomains="false">localhost</domain>');
      expect(netSecSource).toContain('<domain includeSubdomains="false">10.0.2.2</domain>');

      // Invariant 4: User CA certificates only permitted in debug-overrides
      expect(netSecSource).toContain('<debug-overrides>');
    });

    it('verifies that AndroidManifest.xml disables allowBackup and usesCleartextTraffic', () => {
      const manifestPath = path.resolve(__dirname, '../android/app/src/main/AndroidManifest.xml');
      const manifestSource = fs.readFileSync(manifestPath, 'utf8');

      // Invariant 1: allowBackup is explicitly disabled and modern data extraction rules configured
      expect(manifestSource).toContain('android:allowBackup="false"');
      expect(manifestSource).toContain('android:fullBackupContent="false"');
      expect(manifestSource).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');

      const rulesPath = path.resolve(__dirname, '../android/app/src/main/res/xml/data_extraction_rules.xml');
      expect(fs.existsSync(rulesPath)).toBe(true);

      // Invariant 2: Insecure global usesCleartextTraffic is removed from application tag
      expect(manifestSource).not.toContain('android:usesCleartextTraffic="true"');
    });
  });

  // =========================================================================
  // 3. LAN Synchronization Credential Protection (apiClient & useDeviceStore)
  // =========================================================================
  describe('3. LAN Synchronization Credential Protection', () => {
    it('strictly prevents Supabase cloud Bearer token transmission to unencrypted LAN HTTP endpoints', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: [] }),
      } as Response);

      // User has active Supabase cloud session
      apiClient.setToken('supabase-super-secret-cloud-jwt');

      // Device connected to desktop server over LAN (e.g. 192.168.1.100)
      useBackendDiagnosticsStore.setState({ apiUrl: 'http://192.168.1.100:4000/api/v1' });

      await apiClient.getTracks();

      expect(fetchSpy).toHaveBeenCalled();
      const lastCall = fetchSpy.mock.calls[0];
      const requestOptions = lastCall[1] as RequestInit;
      const headers = requestOptions.headers as Record<string, string>;

      // Invariant: Bearer token MUST NOT be sent to unencrypted LAN HTTP endpoint
      expect(headers['Authorization']).toBeUndefined();
      fetchSpy.mockRestore();
    });

    it('allows Bearer token transmission to secure HTTPS endpoints', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: [] }),
      } as Response);

      apiClient.setToken('supabase-super-secret-cloud-jwt');
      useBackendDiagnosticsStore.setState({ apiUrl: 'https://api.aura.audio/api/v1' });

      await apiClient.getTracks();

      expect(fetchSpy).toHaveBeenCalled();
      const lastCall = fetchSpy.mock.calls[0];
      const requestOptions = lastCall[1] as RequestInit;
      const headers = requestOptions.headers as Record<string, string>;

      expect(headers['Authorization']).toBe('Bearer supabase-super-secret-cloud-jwt');
      fetchSpy.mockRestore();
    });

    it('validates destination URLs in useDeviceStore and rejects malicious schemes', async () => {
      const result1 = await useDeviceStore.getState().connectToDesktopServer('javascript:alert(1)');
      expect(result1).toBe(false);

      const result2 = await useDeviceStore.getState().connectToDesktopServer('file:///etc/passwd');
      expect(result2).toBe(false);
    });
  });

  // =========================================================================
  // 4. Gemini AI Companion Key Protection (aiCompanion.ts)
  // =========================================================================
  describe('4. Gemini AI Companion Key Protection', () => {
    it('transmits Google Gemini API key via x-goog-api-key header and never in URL query parameter', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
        if (String(url).includes('generativelanguage.googleapis.com')) {
          return {
            ok: true,
            json: async () => ({
              candidates: [{ content: { parts: [{ text: 'Here is your playlist.' }] } }],
            }),
          } as Response;
        }
        return {
          ok: false,
          json: async () => ({ error: 'Not mocked' }),
        } as Response;
      });

      storageStore.set('aura_ai_key', 'test-gemini-secret-api-key-999');
      storageStore.set('aura_ai_provider', 'gemini');

      const mockTrack = { id: 't1', title: 'Midnight City', artist: 'M83' } as any;
      await aiCompanionService.processPrompt('play something energetic', [mockTrack], mockTrack);

      expect(fetchSpy).toHaveBeenCalled();
      const call = fetchSpy.mock.calls.find((c) => String(c[0]).includes('generativelanguage.googleapis.com'));
      expect(call).toBeDefined();
      if (!call) return;

      const requestUrl = String(call[0]);
      const requestOptions = call[1] as RequestInit;
      const headers = requestOptions.headers as Record<string, string>;

      // Invariant 1: Key is NOT in URL query parameters
      expect(requestUrl).not.toContain('?key=');
      expect(requestUrl).not.toContain('test-gemini-secret-api-key-999');

      // Invariant 2: Key is securely placed in x-goog-api-key header
      expect(headers['x-goog-api-key']).toBe('test-gemini-secret-api-key-999');

      fetchSpy.mockRestore();
    });
  });

  // =========================================================================
  // 5. OAuth & Deep Links Anti-CSRF (oauthState.ts & deepLinks.ts)
  // =========================================================================
  describe('5. OAuth & Deep Link Anti-CSRF Protection', () => {
    it('generates 256-bit cryptographically unpredictable state and validates it upon callback', () => {
      clearOAuthState();
      expect(hasActiveOAuthState()).toBe(false);

      const state = generateOAuthState();
      expect(state).toHaveLength(64); // 32 bytes in hex = 64 characters
      expect(hasActiveOAuthState()).toBe(true);

      // Validate matching state
      const validation = validateAndConsumeOAuthState(state);
      expect(validation.valid).toBe(true);

      // Enforce one-time consumption (replay attack prevention)
      const replayValidation = validateAndConsumeOAuthState(state);
      expect(replayValidation.valid).toBe(false);
      expect(replayValidation.reason).toContain('already consumed');
    });

    it('rejects mismatched OAuth state parameter', () => {
      clearOAuthState();
      const legitimateState = generateOAuthState();

      const validation = validateAndConsumeOAuthState('attacker_injected_state_xyz');
      expect(validation.valid).toBe(false);
      expect(validation.reason).toContain('mismatch');
    });

    it('rejects missing OAuth state parameter when an active login challenge is pending', () => {
      clearOAuthState();
      generateOAuthState();

      const validation = validateAndConsumeOAuthState(null);
      expect(validation.valid).toBe(false);
      expect(validation.reason).toContain('Missing OAuth state');
    });

    it('deepLinks parser rejects invalid schemes and parses only aura: callbacks', () => {
      // Invariant 1: Dangerous schemes return unknown route
      expect(parseDeepLink('javascript:alert(1)').type).toBe('unknown');
      expect(parseDeepLink('content://com.android.providers/tracks').type).toBe('unknown');
      expect(parseDeepLink('intent:#Intent;action=VIEW;end').type).toBe('unknown');

      // Invariant 2: Valid aura:// deep links are parsed correctly
      const validRoute = parseDeepLink('aura://auth/callback?code=abc&state=xyz');
      expect(validRoute.type).toBe('oauth-callback');
    });
  });

  // =========================================================================
  // 6. External URL Dispatch Hardening (AuraBackendPlugin.java)
  // =========================================================================
  describe('6. External URL Dispatch Hardening', () => {
    it('verifies that AuraBackendPlugin.java source restricts openExternalUrl to HTTP and HTTPS only', () => {
      const pluginJavaPath = path.resolve(__dirname, '../android/app/src/main/java/com/aura/app/AuraBackendPlugin.java');
      const pluginSource = fs.readFileSync(pluginJavaPath, 'utf8');

      // Invariant: openExternalUrl validates scheme and host
      expect(pluginSource).toContain('!scheme.equalsIgnoreCase("http") && !scheme.equalsIgnoreCase("https")');
      expect(pluginSource).toContain('Security violation: Only HTTP and HTTPS schemes are permitted');
      expect(pluginSource).toContain('uri.getHost() == null || uri.getHost().trim().isEmpty()');
      expect(pluginSource).toContain('ret.put("loopbackToken", server.getLoopbackToken());');
    });
  });
});
