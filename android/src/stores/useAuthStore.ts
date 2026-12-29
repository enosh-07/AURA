import { create } from 'zustand';
import { apiClient } from '../services/apiClient';
import { supabaseAuth, isSupabaseConfigured } from '../services/supabaseClient';
import { addDeepLinkHandler } from '../platform/deepLinks';
import { isTauri, isCapacitor } from '../platform/platform';
import { useAudioLabStore } from './useAudioLabStore';
import { useUIStore } from './useUIStore';
import { useLibraryStore } from './useLibraryStore';
import { useAudioStore } from './useAudioStore';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  preferences?: {
    accentColor?: string;
    theme?: string;
    visualizerMode?: string;
    visualizerIntensity?: number;
    reducedMotion?: boolean;
    defaultVolume?: number;
    eqBands?: number[];
    bassBoost?: number;
    treble?: number;
    stereoPan?: number;
    reverbLevel?: number;
    eqPreset?: string;
    eqBypassed?: boolean;
  };
}

function applyUserPreferencesToStores(preferences: any) {
  if (!preferences) return;
  if (preferences.eqBands) {
    useAudioLabStore.getState().applyLoadedPreferences({
      bands: preferences.eqBands,
      bassBoost: preferences.bassBoost,
      treble: preferences.treble,
      stereoPan: preferences.stereoPan,
      reverbLevel: preferences.reverbLevel,
      preset: preferences.eqPreset,
      isBypassed: preferences.eqBypassed,
    });
  }
  if (preferences.visualizerMode) {
    useUIStore.getState().setVisualizerMode(preferences.visualizerMode);
  }
  if (preferences.accentColor) {
    useUIStore.getState().setAccentColor(preferences.accentColor);
  }
}

interface AuthState {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSyncingData: boolean;
  isAuthModalOpen: boolean;
  authMode: 'login' | 'register' | 'forgot_password';
  error: string | null;
  notificationMessage: string | null;

  setAuthModalOpen: (open: boolean, mode?: 'login' | 'register' | 'forgot_password') => void;
  setError: (error: string | null) => void;
  setNotificationMessage: (msg: string | null) => void;
  sendEmailOtp: (email: string, name?: string) => Promise<boolean>;
  verifyEmailOtp: (email: string, token: string) => Promise<boolean>;
  login: (email: string, password: string) => Promise<boolean>;
  register: (name: string, email: string, password: string) => Promise<boolean>;
  resetPassword: (email: string) => Promise<boolean>;
  googleLogin: (payload: {
    idToken?: string;
    accessToken?: string;
    credential?: string;
    email?: string;
    name?: string;
    avatarUrl?: string;
    googleId?: string;
  }) => Promise<boolean>;
  logout: () => void;
  checkAuth: () => Promise<void>;
  syncPreferences: (prefs: Partial<UserProfile['preferences']>) => Promise<void>;
}

function hydrateAllStoresPostLogin(userId: string) {
  useAuthStore.setState({ isSyncingData: true });
  Promise.allSettled([
    useLibraryStore.getState().syncUserData(),
    useAudioStore.getState().restorePlaybackFromDB(),
    import('./useAnalyticsStore').then(({ useAnalyticsStore }) => useAnalyticsStore.getState().loadHistory()),
    import('./useProfileStore').then(({ useProfileStore }) => useProfileStore.getState().loadProfile(userId)),
  ]).finally(() => {
    useAuthStore.setState({ isSyncingData: false });
  });
}

const handleUserSessionSet = (user: UserProfile) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('aura_active_user_id', user.id);
      const guestId = localStorage.getItem('aura_persistent_guest_id');
      if (guestId && guestId !== user.id) {
        apiClient.migrateGuestData(guestId, user.id).catch(console.warn);
      }
    }
  } catch {}
};

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isLoading: false,
  isSyncingData: false,
  isAuthModalOpen: false,
  authMode: 'login',
  error: null,
  notificationMessage: null,

  setAuthModalOpen: (open: boolean, mode: 'login' | 'register' | 'forgot_password' = 'login') => {
    set({ isAuthModalOpen: open, authMode: mode, error: null, notificationMessage: null });
  },

  setError: (error: string | null) => set({ error }),
  setNotificationMessage: (notificationMessage: string | null) => set({ notificationMessage }),

  sendEmailOtp: async (email: string, name?: string) => {
    set({ isLoading: true, error: null, notificationMessage: null });
    try {
      const { error } = await supabaseAuth.sendEmailOtp(email, name);
      if (error) throw error;
      set({
        isLoading: false,
        notificationMessage: `Verification code sent to ${email.trim().toLowerCase()}`,
      });
      return true;
    } catch (err: any) {
      set({
        error: err.message || 'Could not send OTP to your email. Verify your address and connection.',
        isLoading: false,
      });
      return false;
    }
  },

  verifyEmailOtp: async (email: string, token: string) => {
    set({ isLoading: true, error: null, notificationMessage: null });
    try {
      const { user: sbUser, session, error } = await supabaseAuth.verifyEmailOtp(email, token);
      if (error) throw error;
      if (!sbUser || !session) {
        throw new Error('Verification succeeded, but no active session was returned.');
      }

      apiClient.setToken(session.access_token);
      const formattedUser: UserProfile = {
        id: sbUser.id,
        name: sbUser.user_metadata?.name || sbUser.user_metadata?.full_name || sbUser.email?.split('@')[0] || 'AURA Listener',
        email: sbUser.email || email.trim().toLowerCase(),
        avatarUrl: sbUser.user_metadata?.avatar_url,
      };
      handleUserSessionSet(formattedUser);
      set({
        user: formattedUser,
        isAuthenticated: true,
        isLoading: false,
        isAuthModalOpen: false,
        error: null,
        notificationMessage: null,
      });
      hydrateAllStoresPostLogin(formattedUser.id);
      try { sessionStorage.setItem('aura_just_logged_in', 'true'); } catch (_) {}
      return true;
    } catch (err: any) {
      set({
        error: err.message || 'Invalid or expired OTP code. Please check and try again.',
        isLoading: false,
      });
      return false;
    }
  },

  login: async (email: string, password: string) => {
    set({ isLoading: true, error: null });
    try {
      // 1. Try Supabase Auth if configured
      if (isSupabaseConfigured()) {
        const { user: sbUser, session, error } = await supabaseAuth.signInWithPassword(email, password);
        if (error) throw error;
        if (sbUser && session) {
          apiClient.setToken(session.access_token);
          const formattedUser: UserProfile = {
            id: sbUser.id,
            name: sbUser.user_metadata?.name || sbUser.email?.split('@')[0] || 'AURA Listener',
            email: sbUser.email || email,
            avatarUrl: sbUser.user_metadata?.avatar_url,
          };
          handleUserSessionSet(formattedUser);
          set({
            user: formattedUser,
            isAuthenticated: true,
            isLoading: false,
            isAuthModalOpen: false,
            error: null,
          });
          useLibraryStore.getState().syncUserData().catch(console.error);
          useAudioStore.getState().restorePlaybackFromDB().catch(console.error);
          try { sessionStorage.setItem('aura_just_logged_in', 'true'); } catch (_) {}
          return true;
        }
      }

      // 2. Fallback to API Client
      const data = await apiClient.login(email, password);
      try { sessionStorage.setItem('aura_just_logged_in', 'true'); } catch (_) {}
      if (data.user) {
        handleUserSessionSet(data.user);
      }
      set({
        user: data.user,
        isAuthenticated: true,
        isLoading: false,
        isAuthModalOpen: false,
        error: null,
      });
      if (data.user?.preferences) {
        applyUserPreferencesToStores(data.user.preferences);
      }
      useLibraryStore.getState().syncUserData().catch(console.error);
      useAudioStore.getState().restorePlaybackFromDB().catch(console.error);
      try { sessionStorage.setItem('aura_just_logged_in', 'true'); } catch (_) {}
      return true;
    } catch (err: any) {
      set({
        error: err.message || 'Login failed. Please check your credentials.',
        isLoading: false,
      });
      return false;
    }
  },

  register: async (name: string, email: string, password: string) => {
    set({ isLoading: true, error: null });
    try {
      // 1. Try Supabase Auth if configured
      if (isSupabaseConfigured()) {
        const { user: sbUser, session, error } = await supabaseAuth.signUp(email, password, name);
        if (error) throw error;
        if (sbUser) {
          if (session) {
            apiClient.setToken(session.access_token);
          }
          const formattedUser: UserProfile = {
            id: sbUser.id,
            name: name,
            email: sbUser.email || email,
            avatarUrl: sbUser.user_metadata?.avatar_url,
          };
          set({
            user: formattedUser,
            isAuthenticated: Boolean(session),
            isLoading: false,
            isAuthModalOpen: !session, // Keep open if confirmation required
            notificationMessage: session ? null : 'Confirmation email sent! Please check your inbox.',
            error: null,
          });
          if (session) {
            handleUserSessionSet(formattedUser);
            useLibraryStore.getState().syncUserData().catch(console.error);
            useAudioStore.getState().restorePlaybackFromDB().catch(console.error);
          }
          return true;
        }
      }

      // 2. Fallback to API Client
      const data = await apiClient.register(name, email, password);
      if (data.user) {
        handleUserSessionSet(data.user);
      }
      set({
        user: data.user,
        isAuthenticated: true,
        isLoading: false,
        isAuthModalOpen: false,
        error: null,
      });
      if (data.user?.preferences) {
        applyUserPreferencesToStores(data.user.preferences);
      }
      useLibraryStore.getState().syncUserData().catch(console.error);
      useAudioStore.getState().restorePlaybackFromDB().catch(console.error);
      try { sessionStorage.setItem('aura_just_logged_in', 'true'); } catch (_) {}
      return true;
    } catch (err: any) {
      set({
        error: err.message || 'Registration failed.',
        isLoading: false,
      });
      return false;
    }
  },

  resetPassword: async (email: string) => {
    set({ isLoading: true, error: null });
    try {
      if (isSupabaseConfigured()) {
        const { error } = await supabaseAuth.resetPasswordForEmail(email);
        if (error) throw error;
        set({
          isLoading: false,
          notificationMessage: 'Password reset link sent to your email address.',
        });
        return true;
      }
      set({
        isLoading: false,
        notificationMessage: 'Password reset instructions have been dispatched.',
      });
      return true;
    } catch (err: any) {
      set({
        error: err.message || 'Failed to send password reset email.',
        isLoading: false,
      });
      return false;
    }
  },

  googleLogin: async (payload) => {
    set({ isLoading: true, error: null });
    try {
      if (isSupabaseConfigured()) {
        const { url, error } = await supabaseAuth.signInWithGoogle();
        if (error) throw error;
        const { Capacitor } = await import('@capacitor/core');
        const isCapacitorNative =
          Capacitor.isNativePlatform() ||
          Capacitor.getPlatform() === 'android' ||
          Capacitor.getPlatform() === 'ios' ||
          isCapacitor ||
          (typeof window !== 'undefined' && Boolean((window as any).Capacitor?.isNativePlatform?.()));

        if (isCapacitorNative) {
          if (!url) {
            throw new Error('Could not initialize Google sign-in URL.');
          }
          try {
            const { Browser } = await import('@capacitor/browser');
            let finishHandle: { remove: () => Promise<void> } | null = null;
            try {
              const { App } = await import('@capacitor/app');
              const resumeHandle = await App.addListener('appStateChange', async ({ isActive }) => {
                if (!isActive) return;
                resumeHandle.remove().catch(() => {});
                // Check if Supabase session became active upon returning from Chrome Custom Tabs
                const activeSession = await supabaseAuth.getSession().catch(() => null);
                if (activeSession?.user && !useAuthStore.getState().isAuthenticated) {
                  apiClient.setToken(activeSession.access_token);
                  const formattedUser: UserProfile = {
                    id: activeSession.user.id,
                    name:
                      activeSession.user.user_metadata?.name ||
                      activeSession.user.user_metadata?.full_name ||
                      activeSession.user.email?.split('@')[0] ||
                      'AURA Listener',
                    email: activeSession.user.email || '',
                    avatarUrl: activeSession.user.user_metadata?.avatar_url,
                  };
                  handleUserSessionSet(formattedUser);
                  useAuthStore.setState({
                    user: formattedUser,
                    isAuthenticated: true,
                    isLoading: false,
                    isAuthModalOpen: false,
                    error: null,
                    notificationMessage: null,
                  });
                  hydrateAllStoresPostLogin(formattedUser.id);
                }
              });
            } catch {}

            try {
              finishHandle = await Browser.addListener('browserFinished', () => {
                finishHandle?.remove().catch(() => {});
                setTimeout(async () => {
                  const st = useAuthStore.getState();
                  if (!st.isAuthenticated) {
                    const activeSession = await supabaseAuth.getSession().catch(() => null);
                    if (activeSession?.user) {
                      apiClient.setToken(activeSession.access_token);
                      const formattedUser: UserProfile = {
                        id: activeSession.user.id,
                        name:
                          activeSession.user.user_metadata?.name ||
                          activeSession.user.email?.split('@')[0] ||
                          'AURA Listener',
                        email: activeSession.user.email || '',
                        avatarUrl: activeSession.user.user_metadata?.avatar_url,
                      };
                      handleUserSessionSet(formattedUser);
                      useAuthStore.setState({
                        user: formattedUser,
                        isAuthenticated: true,
                        isLoading: false,
                        isAuthModalOpen: false,
                        error: null,
                        notificationMessage: null,
                      });
                      hydrateAllStoresPostLogin(formattedUser.id);
                      return;
                    }
                  }
                  if (
                    !st.isAuthenticated &&
                    !_isProcessingOAuthCallback &&
                    st.notificationMessage === 'Complete Google sign-in in your browser...'
                  ) {
                    useAuthStore.setState({
                      isLoading: false,
                      notificationMessage: null,
                      error:
                        'Browser did not redirect back to AURA (or hit localhost). Use Email OTP above for instant login, or add "aura://auth/callback" to Supabase Auth → Redirect URLs.',
                    });
                  }
                }, 1500);
              });
            } catch {}
            await Browser.open({ url });
          } catch (browserErr) {
            console.warn('[useAuthStore] Browser plugin open failed, using AuraBackend/window.open fallback:', browserErr);
            const cap = (window as any).Capacitor;
            if (cap?.Plugins?.AuraBackend?.openExternalUrl) {
              await cap.Plugins.AuraBackend.openExternalUrl({ url });
            } else {
              window.open(url, '_system');
            }
          }
        } else if (!isTauri && url && typeof window !== 'undefined') {
          window.location.href = url;
          return true;
        }

        set({
          isLoading: false,
          notificationMessage: 'Complete Google sign-in in your browser...',
        });

        // Loopback polling ONLY on Desktop Tauri. Never poll localhost on native mobile!
        if (isTauri) {
          let attempts = 0;
          const maxAttempts = 90;
          const pollInterval = setInterval(async () => {
            attempts++;
            if (attempts > maxAttempts || useAuthStore.getState().isAuthenticated) {
              clearInterval(pollInterval);
              return;
            }
            const sessionData = await apiClient.getOAuthSession();
            if (sessionData && (sessionData.hash || sessionData.query)) {
              clearInterval(pollInterval);
              const raw = sessionData.hash || sessionData.query || '';
              await handleOAuthSessionPayload(raw);
            }
          }, 1000);
        }

        return true;
      }

      if (payload && (payload.credential || payload.accessToken || payload.idToken)) {
        const data = await apiClient.googleLogin(payload);
        set({
          user: data.user,
          isAuthenticated: true,
          isLoading: false,
          isAuthModalOpen: false,
          error: null,
        });
        if (data.user?.preferences) {
          applyUserPreferencesToStores(data.user.preferences);
        }
        useLibraryStore.getState().syncUserData().catch(console.error);
        useAudioStore.getState().restorePlaybackFromDB().catch(console.error);
        return true;
      }

      throw new Error(
        'Google authentication is currently unavailable. Please sign in with email and password, or configure Supabase credentials.'
      );
    } catch (err: any) {
      set({
        error: err.message || 'Google sign-in failed. Please try again.',
        isLoading: false,
      });
      return false;
    }
  },

  logout: () => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('aura_active_user_id');
      }
    } catch {}
    if (isSupabaseConfigured()) {
      supabaseAuth.signOut().catch(console.error);
    }
    apiClient.setToken(null);
    set({ user: null, isAuthenticated: false });
    useLibraryStore.getState().resetToGuestLibrary().catch(console.error);
  },

  checkAuth: async () => {
    try {
      if (isSupabaseConfigured()) {
        // If web URL has OAuth callback fragment or query, exchange it
        if (
          typeof window !== 'undefined' &&
          (window.location.hash.includes('access_token=') || window.location.search.includes('code='))
        ) {
          const res = await supabaseAuth.handleOAuthCallback(window.location.href);
          if (res.session?.user) {
            // Clean up hash/query from browser address bar
            window.history.replaceState({}, document.title, window.location.pathname);
          }
        }

        const session = await supabaseAuth.getSession();
        if (session?.user) {
          apiClient.setToken(session.access_token);
          const formattedUser: UserProfile = {
            id: session.user.id,
            name: session.user.user_metadata?.name || session.user.email?.split('@')[0] || 'AURA Listener',
            email: session.user.email || '',
            avatarUrl: session.user.user_metadata?.avatar_url,
          };
          handleUserSessionSet(formattedUser);
          set({ user: formattedUser, isAuthenticated: true });
          useLibraryStore.getState().syncUserData().catch(console.error);
          useAudioStore.getState().restorePlaybackFromDB().catch(console.error);
          return;
        }
      }

      const user = await apiClient.getMe();
      if (user) {
        handleUserSessionSet(user);
        set({ user, isAuthenticated: true });
        if (user.preferences) {
          applyUserPreferencesToStores(user.preferences);
        }
        useLibraryStore.getState().syncUserData().catch(console.error);
        useAudioStore.getState().restorePlaybackFromDB().catch(console.error);
        return;
      }

      // Check for active desktop / local session sync ONLY on desktop
      if (isTauri) {
        const activeSession = await apiClient.getActiveDesktopSession();
        if (activeSession?.user) {
          set({ user: activeSession.user, isAuthenticated: true });
          if (activeSession.user.preferences) {
            applyUserPreferencesToStores(activeSession.user.preferences);
          }
          useLibraryStore.getState().syncUserData().catch(console.error);
          useAudioStore.getState().restorePlaybackFromDB().catch(console.error);
          return;
        }
      }

      set({ user: null, isAuthenticated: false });
    } catch {
      set({ user: null, isAuthenticated: false });
    }
  },

  syncPreferences: async (prefs: any) => {
    const { isAuthenticated, user } = get();
    if (!isAuthenticated || !user) return;
    try {
      const updated = await apiClient.updatePreferences(prefs);
      if (updated) {
        set({ user: { ...user, preferences: updated } });
      }
    } catch {
      // Ignore background preference sync errors
    }
  },
}));

let _isProcessingOAuthCallback = false;

async function handleOAuthSessionPayload(params: URLSearchParams | string): Promise<boolean> {
  if (_isProcessingOAuthCallback) {
    return false;
  }
  _isProcessingOAuthCallback = true;

  try {
    // If Chrome Custom Tab is open on mobile, close it cleanly
    try {
      const { Browser } = await import('@capacitor/browser');
      await Browser.close();
    } catch {}

    useAuthStore.setState({ isLoading: true, error: null });
    const { session, error } = await supabaseAuth.handleOAuthCallback(params);
    if (error) {
      const errorMsg = error.message?.toLowerCase().includes('access_denied')
        ? 'Google sign-in was cancelled.'
        : (error.message || 'Authentication failed.');
      useAuthStore.setState({ isLoading: false, error: errorMsg });
      return false;
    }
    if (session?.user) {
      apiClient.setToken(session.access_token);
      const formattedUser: UserProfile = {
        id: session.user.id,
        name: session.user.user_metadata?.name || session.user.email?.split('@')[0] || 'AURA Listener',
        email: session.user.email || '',
        avatarUrl: session.user.user_metadata?.avatar_url,
      };
      handleUserSessionSet(formattedUser);
      useAuthStore.setState({
        user: formattedUser,
        isAuthenticated: true,
        isLoading: false,
        isAuthModalOpen: false,
        error: null,
        notificationMessage: 'Successfully signed in with Google!',
      });
      hydrateAllStoresPostLogin(formattedUser.id);
      try { sessionStorage.setItem('aura_just_logged_in', 'true'); } catch (_) {}
      return true;
    } else {
      useAuthStore.setState({ isLoading: false });
      return false;
    }
  } finally {
    _isProcessingOAuthCallback = false;
  }
}

// Listen for deep link OAuth callbacks (aura://auth/callback or aura://oauth/callback)
addDeepLinkHandler(async (route) => {
  if (route.type === 'oauth-callback') {
    await handleOAuthSessionPayload(route.params);
  }
});

// Sync Supabase Auth state changes dynamically
if (isSupabaseConfigured()) {
  supabaseAuth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' && session?.user) {
      const currentAuth = useAuthStore.getState().isAuthenticated;
      if (!currentAuth) {
        apiClient.setToken(session.access_token);
        const formattedUser: UserProfile = {
          id: session.user.id,
          name: session.user.user_metadata?.name || session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'AURA Listener',
          email: session.user.email || '',
          avatarUrl: session.user.user_metadata?.avatar_url,
        };
        handleUserSessionSet(formattedUser);
        useAuthStore.setState({
          user: formattedUser,
          isAuthenticated: true,
          isLoading: false,
          isAuthModalOpen: false,
          error: null,
        });
        hydrateAllStoresPostLogin(formattedUser.id);
      }
    } else if (event === 'SIGNED_OUT') {
      useAuthStore.setState({ user: null, isAuthenticated: false });
    }
  });
}

