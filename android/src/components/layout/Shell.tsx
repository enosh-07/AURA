import React, { useEffect } from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useAnalyticsStore } from '../../stores/useAnalyticsStore';
import { useRecommendationStore } from '../../stores/useRecommendationStore';

import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { MobileNav } from './MobileNav';
import { MiniPlayer } from '../player/MiniPlayer';
import { FullscreenPlayer } from '../player/FullscreenPlayer';
import { AudioLabModal } from '../audioLab/AudioLabModal';
import { SleepTimerModal } from '../common/SleepTimerModal';
import { AuraCompanionModal } from '../ai/AuraCompanionModal';
import { QueueDrawer } from '../player/QueueDrawer';
import { CommandPalette } from '../common/CommandPalette';
import { AuthModal } from '../auth/AuthModal';
import { AudioQualityPanel } from '../player/AudioQualityPanel';
import { DeviceSelectorModal } from '../player/DeviceSelectorModal';
import { useAuthStore } from '../../stores/useAuthStore';

import { HomeView } from '../views/HomeView';
import { SearchView } from '../views/SearchView';
import { LibraryView } from '../views/LibraryView';
import { PlaylistView } from '../views/PlaylistView';
import { InsightsView } from '../views/InsightsView';
import { SocialRoomView } from '../views/SocialRoomView';
import { LocalMusicStudio } from '../studio/LocalMusicStudio';
import { ArtistView } from '../views/ArtistView';
import { AlbumView } from '../views/AlbumView';
import { SettingsView } from '../settings/SettingsView';
import { DownloadsView } from '../views/DownloadsView';
import { Mp3CutterView } from '../views/Mp3CutterView';
import { ProfileView } from '../views/ProfileView';
import { DownloadModal } from '../downloads/DownloadModal';
import { useAudioStore } from '../../stores/useAudioStore';

import { GuestMigrationModal } from '../common/GuestMigrationModal';
import { realtimeSync } from '../../services/realtimeSync';
import { registerAndroidBackButtonHandler } from '../../platform';

import { ErrorBoundary } from '../common/ErrorBoundary';

export const Shell: React.FC = () => {
  const activeView = useUIStore((state) => state.activeView);
  const loadInitialData = useLibraryStore((state) => state.loadInitialData);
  const loadHistory = useAnalyticsStore((state) => state.loadHistory);
  const checkAuth = useAuthStore((state) => state.checkAuth);
  const currentTrack = useAudioStore((state) => state.currentTrack);

  useEffect(() => {
    const unregisterBack = registerAndroidBackButtonHandler();
    return () => {
      unregisterBack();
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function initApp() {
      try {
        await checkAuth();
      } catch (err) {
        console.warn('Auth initialization fallback:', err);
      }

      if (isMounted) {
        await Promise.all([
          loadInitialData(),
          loadHistory(),
          useAudioStore.getState().loadRecentHistory(),
        ]);
        useRecommendationStore.getState().initialize().catch(() => {});
      }
    }

    initApp();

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
        return <LibraryView />;
      case 'playlist':
        return <PlaylistView />;
      case 'insights':
        return <InsightsView />;
      case 'social':
        return <SocialRoomView />;
      case 'studio':
        return <LocalMusicStudio />;
      case 'settings':
        return <SettingsView />;
      case 'downloads':
        return <DownloadsView />;
      case 'cutter':
        return <Mp3CutterView />;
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
          } max-w-7xl mx-auto scroll-smooth`}
          style={{ overscrollBehaviorY: 'contain' }}
        >
          <ErrorBoundary fallbackTitle="View Failed to Render">
            {renderView()}
          </ErrorBoundary>
        </main>

        {/* Mobile Navigation */}
        <MobileNav />

        {/* Persistent Bottom Mini Player */}
        <ErrorBoundary isInline fallbackTitle="Mini Player">
          <MiniPlayer />
        </ErrorBoundary>
      </div>

      {/* Global Modals & Overlays */}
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
        <FullscreenPlayer />
      </ErrorBoundary>
      <AudioLabModal />
      <SleepTimerModal />
      <AuraCompanionModal />
      <QueueDrawer />
      <CommandPalette />
      <AuthModal />
      <AudioQualityPanel />
      <GuestMigrationModal />
      <DownloadModal />
      <DeviceSelectorModal />
    </div>
  );
};

