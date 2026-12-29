/**
 * AURA Deep Links — Platform Abstraction
 * =========================================
 * Handles aura:// and HTTPS universal links across:
 *   - Web:         Ignored (handled by URL routing)
 *   - Android:     Capacitor App plugin appUrlOpen event
 *   - iOS:         Capacitor App plugin appUrlOpen event
 *   - Desktop:     Tauri deep-link plugin event
 *
 * Route patterns:
 *   aura://track/<id>
 *   aura://album/<id>
 *   aura://playlist/<id>
 *   aura://artist/<id>
 *   aura://oauth/callback (auth flow only, not user-facing)
 *
 * HTTPS universal links (future — configure domain in production):
 *   https://aura.example.com/track/<id>  →  aura://track/<id>
 */

import { isCapacitor, isTauri } from './platform';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type DeepLinkRoute =
  | { type: 'track'; id: string }
  | { type: 'album'; id: string }
  | { type: 'playlist'; id: string }
  | { type: 'artist'; id: string }
  | { type: 'oauth-callback'; params: URLSearchParams }
  | { type: 'unknown'; raw: string };

export type DeepLinkHandler = (route: DeepLinkRoute) => void;

// ---------------------------------------------------------------------------
// URL parser
// ---------------------------------------------------------------------------

export function parseDeepLink(url: string): DeepLinkRoute {
  try {
    const parsed = new URL(url);
    const protocol = parsed.protocol;
    const host = parsed.hostname;    // 'track', 'album', etc. in aura:// scheme
    const path = parsed.pathname;    // '/<id>'
    const id = path.replace(/^\//, '');

    // Strictly validate protocol: only aura: scheme and verified https: universal links are accepted
    if (protocol !== 'aura:' && protocol !== 'https:') {
      return { type: 'unknown', raw: url };
    }

    // aura://oauth/callback or aura://auth/callback
    if (protocol === 'aura:' && (host === 'oauth' || host === 'auth') && (path === '/callback' || path === '/callback/')) {
      const searchParams = new URLSearchParams(parsed.search);
      const hashStr = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
      const hashParams = new URLSearchParams(hashStr);
      const params = new URLSearchParams();
      searchParams.forEach((val, key) => params.set(key, val));
      hashParams.forEach((val, key) => params.set(key, val));
      return { type: 'oauth-callback', params };
    }

    if (host === 'track' && id) return { type: 'track', id };
    if (host === 'album' && id) return { type: 'album', id };
    if (host === 'playlist' && id) return { type: 'playlist', id };
    if (host === 'artist' && id) return { type: 'artist', id };

    // HTTPS universal link fallback
    if (parsed.protocol === 'https:') {
      const segments = path.split('/').filter(Boolean);
      if (segments[0] === 'track' && segments[1]) return { type: 'track', id: segments[1] };
      if (segments[0] === 'album' && segments[1]) return { type: 'album', id: segments[1] };
      if (segments[0] === 'playlist' && segments[1]) return { type: 'playlist', id: segments[1] };
      if (segments[0] === 'artist' && segments[1]) return { type: 'artist', id: segments[1] };
    }
  } catch {
    // Not a valid URL
  }
  return { type: 'unknown', raw: url };
}

/**
 * Creates canonical HTTPS sharing URL and native deep link for a track.
 * Eliminates localhost URLs on mobile Capacitor.
 */
export function createTrackShareUrl(trackId: string): { url: string; deepLink: string } {
  const cleanId = encodeURIComponent(trackId);
  return {
    url: `https://aura-music.app/track/${cleanId}`,
    deepLink: `aura://track/${cleanId}`,
  };
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

let _handlers: DeepLinkHandler[] = [];
let _registered = false;
let _pendingRoute: DeepLinkRoute | null = null;

export function addDeepLinkHandler(handler: DeepLinkHandler): () => void {
  _handlers.push(handler);

  // If a deep link arrived before this handler registered (e.g. cold start launchUrl), dispatch immediately
  if (_pendingRoute) {
    const routeToDispatch = _pendingRoute;
    _pendingRoute = null;
    setTimeout(() => {
      try {
        handler(routeToDispatch);
      } catch (err) {
        console.error('[deepLinks] Error dispatching queued route to handler:', err);
      }
    }, 0);
  }

  return () => {
    _handlers = _handlers.filter((h) => h !== handler);
  };
}

function dispatchDeepLink(url: string) {
  const route = parseDeepLink(url);
  if (_handlers.length === 0) {
    // Queue route so that handlers registered shortly after cold start receive it
    _pendingRoute = route;
  } else {
    _handlers.forEach((h) => {
      try {
        h(route);
      } catch (err) {
        console.error('[deepLinks] Handler dispatch error:', err);
      }
    });
  }
}

/**
 * Call once at app startup to register platform deep link listeners.
 */
export async function registerDeepLinkListeners(): Promise<void> {
  if (_registered) return;
  _registered = true;

  try {
    const { Capacitor } = await import('@capacitor/core');
    const isCap =
      Capacitor.isNativePlatform() ||
      Capacitor.getPlatform() === 'android' ||
      Capacitor.getPlatform() === 'ios' ||
      isCapacitor ||
      (typeof window !== 'undefined' && Boolean((window as any).Capacitor?.isNativePlatform?.()));

    if (isCap) {
      const { App } = await import('@capacitor/app');
      await App.addListener('appUrlOpen', (data) => {
        if (data.url) dispatchDeepLink(data.url);
      });

      // Handle app launched via deep link from cold/stopped state
      try {
        const launchUrl = await App.getLaunchUrl();
        if (launchUrl?.url) {
          dispatchDeepLink(launchUrl.url);
        }
      } catch (launchErr) {
        console.warn('[deepLinks] App.getLaunchUrl check error:', launchErr);
      }
      return;
    }
  } catch (err) {
    console.warn('[deepLinks] Capacitor registration failed or not supported in this runtime:', err);
  }

  if (isTauri) {
    const { listen } = await import('@tauri-apps/api/event');
    await listen<string>('deep-link://new-url', (event) => {
      dispatchDeepLink(event.payload);
    });

    // Also check command line args for launch URL
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const args = await invoke<string[]>('plugin:deep-link|get_current_url');
      if (Array.isArray(args)) args.forEach(dispatchDeepLink);
    } catch {
      // Plugin command may not be available
    }
    return;
  }

  // Web: parse current URL on load
  const url = window.location.href;
  if (url.includes('/track/') || url.includes('/album/') || url.includes('/playlist/')) {
    dispatchDeepLink(url);
  }
}

// ---------------------------------------------------------------------------
// Generate share-able deep links
// ---------------------------------------------------------------------------

const DEEP_LINK_DOMAIN = (import.meta as any).env?.VITE_DEEP_LINK_DOMAIN ?? 'aura.example.com';

export function buildDeepLink(type: 'track' | 'album' | 'playlist' | 'artist', id: string): { native: string; https: string } {
  return {
    native: `aura://${type}/${id}`,
    https: `https://${DEEP_LINK_DOMAIN}/${type}/${id}`,
  };
}
