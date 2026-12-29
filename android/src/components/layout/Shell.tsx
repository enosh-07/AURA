import React, { useEffect, useState, Suspense } from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useAnalyticsStore } from '../../stores/useAnalyticsStore';
import { useRecommendationStore } from '../../stores/useRecommendationStore';
import { useDownloadStore } from '../../stores/useDownloadStore';

import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { MobileNav } from './MobileNav';
import { MiniPlayer } from '../player/MiniPlayer';
import { useAuthStore } from '../../stores/useAuthStore';
import { playbackCoordinator } from '../../services/playbackCoordinator.service';

// Fast Path Core View (immediately painted on cold start)
import { HomeView } from '../views/HomeView';

// Code-split Secondary Views & Overlays (loaded strictly on demand so cold start stays instant)
const SearchView = React.lazy(() => import('../views/SearchView').then((m) => ({ default: m.SearchView })));
const LibraryView = React.lazy(() => import('../views/LibraryView').then((m) => ({ default: m.LibraryView })));
const PlaylistView = React.lazy(() => import('../views/PlaylistView').then((m) => ({ default: m.PlaylistView })));
const ArtistView = React.lazy(() => import('../views/ArtistView').then((m) => ({ default: m.ArtistView })));
const AlbumView = React.lazy(() => import('../views/AlbumView').then((m) => ({ default: m.AlbumView })));
const InsightsView = React.lazy(() => import('../views/InsightsView').then((m) => ({ default: m.InsightsView })));
const SettingsView = React.lazy(() => import('../settings/SettingsView').then((m) => ({ default: m.SettingsView })));
const ProfileView = React.lazy(() => import('../views/ProfileView').then((m) => ({ default: m.ProfileView })));

const FullscreenPlayer = React.lazy(() => import('../player/FullscreenPlayer').then((m) => ({ default: m.FullscreenPlayer })));
const DynamicIsland = React.lazy(() => import('../player/DynamicIsland').then((m) => ({ default: m.DynamicIsland })));
const AudioLabModal = React.lazy(() => import('../audioLab/AudioLabModal').then((m) => ({ default: m.AudioLabModal })));
const SleepTimerModal = React.lazy(() => import('../common/SleepTimerModal').then((m) => ({ default: m.SleepTimerModal })));
const AuraCompanionModal = React.lazy(() => import('../ai/AuraCompanionModal').then((m) => ({ default: m.AuraCompanionModal })));
const QueueDrawer = React.lazy(() => import('../player/QueueDrawer').then((m) => ({ default: m.QueueDrawer })));
const CommandPalette = React.lazy(() => import('../common/CommandPalette').then((m) => ({ default: m.CommandPalette })));
const AuthModal = React.lazy(() => import('../auth/AuthModal').then((m) => ({ default: m.AuthModal })));
const AudioQualityPanel = React.lazy(() => import('../player/AudioQualityPanel').then((m) => ({ default: m.AudioQualityPanel })));
const DeviceSelectorModal = React.lazy(() => import('../player/DeviceSelectorModal').then((m) => ({ default: m.DeviceSelectorModal })));
const AuraRewindModal = React.lazy(() => import('../insights/AuraRewindModal').then((m) => ({ default: m.AuraRewindModal })));
const SongCreditsModal = React.lazy(() => import('../common/SongCreditsModal').then((m) => ({ default: m.SongCreditsModal })));
const DownloadModal = React.lazy(() => import('../downloads/DownloadModal').then((m) => ({ default: m.DownloadModal })));
const GuestMigrationModal = React.lazy(() => import('../common/GuestMigrationModal').then((m) => ({ default: m.GuestMigrationModal })));
const PermissionsOnboardingModal = React.lazy(() => import('../common/PermissionsOnboardingModal').then((m) => ({ default: m.PermissionsOnboardingModal })));

import { useAudioStore } from '../../stores/useAudioStore';
import { realtimeSync } from '../../services/realtimeSync';
import { registerAndroidBackButtonHandler } from '../../platform';

import { ErrorBoundary } from '../common/ErrorBoundary';

export const Shell: React.FC = () => {
  const activeView = useUIStore((state) => state.activeView);
  const isFullscreenPlayerOpen = useUIStore((state) => state.isFullscreenPlayerOpen);
  const isAudioLabOpen = useUIStore((state) => state.isAudioLabOpen);
  const isSleepTimerOpen = useUIStore((state) => state.isSleepTimerOpen);
  const isAICompanionOpen = useUIStore((state) => state.isAICompanionOpen);
  const isQueueDrawerOpen = useUIStore((state) => state.isQueueDrawerOpen);
  const isQualityPanelOpen = useUIStore((state) => state.isQualityPanelOpen);
  const isRewindOpen = useUIStore((state) => state.isRewindOpen);
  const isCommandPaletteOpen = useUIStore((state) => state.isCommandPaletteOpen);
  const isCreditsModalOpen = useUIStore((state) => state.isCreditsModalOpen);
  const creditsTrack = useUIStore((state) => state.creditsTrack);
  const closeCreditsModal = useUIStore((state) => state.closeCreditsModal);

  const isAuthModalOpen = useAuthStore((state) => state.isAuthModalOpen);
  const isDownloadModalOpen = useDownloadStore((state) => state.isDownloadModalOpen);

  const loadInitialData = useLibraryStore((state) => state.loadInitialData);
  const loadHistory = useAnalyticsStore((state) => state.loadHistory);
  const checkAuth = useAuthStore((state) => state.checkAuth);
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const [hasSettledFirstPaint, setHasSettledFirstPaint] = useState(false);

  useEffect(() => {
    const unregisterBack = registerAndroidBackButtonHandler();
    return () => {
      unregisterBack();
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    let bootTimer: ReturnType<typeof setTimeout> | null = null;

    async function initApp() {
      // Immediately reconcile with active native ExoPlayer session if Activity recreated from Recents
      playbackCoordinator.reconcileWithNativePlayer().catch(() => {});

      // Run auth check, library hydration, and history concurrently without blocking initial frame
      await Promise.allSettled([
        checkAuth().catch((err) => console.warn('Auth initialization fallback:', err)),
        loadInitialData(),
        loadHistory(),
        useAudioStore.getState().loadRecentHistory(),
      ]);

      if (isMounted) {
        setHasSettledFirstPaint(true);
        useRecommendationStore.getState().initialize().catch(() => {});
      }
    }

    // Yield one animation frame so the initial Home shell paints before heavy IDB/SQLite hydration starts
    const rafId = typeof requestAnimationFrame !== 'undefined'
      ? requestAnimationFrame(() => {
          bootTimer = setTimeout(() => {
            initApp();
          }, 0);
        })
      : ((bootTimer = setTimeout(() => initApp(), 0)) as unknown as number);

    const unsubscribe = realtimeSync.subscribe((event) => {
      if (
        event.type === 'LIKE_MUTATION' ||
        event.type === 'PLAYLIST_MUTATION' ||
        event.type === 'LIBRARY_REFRESH'
      ) {
        useLibraryStore.getState().syncUserData().catch(console.error);
      }
    });

    return () => {
      isMounted = false;
      if (typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(rafId);
      if (bootTimer) clearTimeout(bootTimer);
      unsubscribe();
    };
  }, [checkAuth, loadInitialData, loadHistory]);

  const renderView = () => {
    switch (activeView) {
      case 'home':
        return <HomeView />;
      case 'search':
        return <SearchView />;
      case 'artist':
        return <ArtistView />;
      case 'album':
        return <AlbumView />;
      case 'library':
      case 'downloads':
      case 'studio':
      case 'cutter':
        return <LibraryView />;
      case 'playlist':
        return <PlaylistView />;
      case 'insights':
        return <InsightsView />;
      case 'settings':
        return <SettingsView />;
      case 'profile':
        return <ProfileView />;
      default:
        return <HomeView />;
    }
  };

  return (
    <div className="flex h-full min-h-0 h-[100dvh] w-full max-w-full bg-[var(--aura-bg,#07070a)] text-slate-100 overflow-hidden relative font-sans transition-colors duration-700">
      {/* Subtle Restrained Ambient Mesh */}
      <div className="absolute inset-0 bg-aura-mesh pointer-events-none opacity-60" />

      {/* Sidebar on desktop */}
      <Sidebar />

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 w-full min-w-0 max-w-full flex flex-col h-full overflow-hidden relative">
        <Header />

        <main
          className={`flex-1 min-h-0 w-full min-w-0 max-w-full overflow-y-auto overflow-x-hidden px-3.5 sm:px-8 pt-3 sm:pt-6 ${
            currentTrack
              ? 'pb-[calc(var(--mobile-nav-height,3.5rem)+var(--mini-player-height,4rem)+var(--safe-area-bottom,0px)+1rem)] md:pb-28'
              : 'pb-[calc(var(--mobile-nav-height,3.5rem)+var(--safe-area-bottom,0px)+1rem)] md:pb-12'
          } max-w-7xl mx-auto`}
          style={{
            overscrollBehaviorY: 'contain',
            WebkitOverflowScrolling: 'touch',
            touchAction: 'pan-y',
          }}
        >
          <ErrorBoundary fallbackTitle="View Failed to Render">
            <Suspense
              fallback={
                <div className="w-full py-16 flex flex-col items-center justify-center gap-3 animate-pulse">
                  <div className="w-8 h-8 rounded-full border-2 border-aura-cyan/30 border-t-aura-cyan animate-spin" />
                  <span className="text-xs font-mono text-white/40 tracking-wider uppercase">Loading Workspace</span>
                </div>
              }
            >
              {renderView()}
              <div className="h-4 shrink-0 md:hidden" aria-hidden="true" />
            </Suspense>
          </ErrorBoundary>
        </main>

        {/* Mobile Navigation */}
        <MobileNav />

        {/* Persistent Bottom Mini Player */}
        <ErrorBoundary isInline fallbackTitle="Mini Player">
          <MiniPlayer />
        </ErrorBoundary>
      </div>

      {/* Floating Dynamic Island (lazy-mounted only when track exists) */}
      {currentTrack && (
        <ErrorBoundary isInline fallbackTitle="Dynamic Island">
          <Suspense fallback={null}>
            <DynamicIsland />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Global Overlays & Modals (strictly lazy-mounted only when opened) */}
      {isFullscreenPlayerOpen && currentTrack && (
        <ErrorBoundary
          isOverlay
          fallbackTitle="Player Error"
          onReset={() => {
            try {
              useUIStore.getState().setFullscreenPlayerOpen(false);
            } catch (e) {
              console.warn('[Shell] Error resetting player overlay:', e);
            }
          }}
        >
          <Suspense fallback={null}>
            <FullscreenPlayer />
          </Suspense>
        </ErrorBoundary>
      )}

      <Suspense fallback={null}>
        {isAudioLabOpen && <AudioLabModal />}
        {isSleepTimerOpen && <SleepTimerModal />}
        {isAICompanionOpen && <AuraCompanionModal />}
        {isQueueDrawerOpen && <QueueDrawer />}
        {isCommandPaletteOpen && <CommandPalette />}
        {isAuthModalOpen && <AuthModal />}
        {isQualityPanelOpen && <AudioQualityPanel />}
        {isDownloadModalOpen && <DownloadModal />}
        {isRewindOpen && <AuraRewindModal />}
        {hasSettledFirstPaint && (
          <>
            <GuestMigrationModal />
            <DeviceSelectorModal />
            <PermissionsOnboardingModal />
          </>
        )}
        {isCreditsModalOpen && (
          <SongCreditsModal
            isOpen={isCreditsModalOpen}
            track={creditsTrack || currentTrack}
            onClose={closeCreditsModal}
          />
        )}
      </Suspense>
    </div>
  );
};
