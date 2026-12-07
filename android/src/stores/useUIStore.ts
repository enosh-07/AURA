import { create } from 'zustand';
import { VisualizerMode, Album, Track, Playlist } from '../types/audio';
import { trackIntelligenceService } from '../services/trackIntelligence.service';

export type MainView =
  | 'home'
  | 'library'
  | 'search'
  | 'insights'
  | 'social'
  | 'studio'
  | 'playlist'
  | 'artist'
  | 'album'
  | 'settings'
  | 'downloads'
  | 'cutter'
  | 'profile';

interface UIStoreState {
  activeView: MainView;
  previousView: MainView | null;
  selectedPlaylistId: string | null;
  selectedPlaylistMetadata: (Playlist & { tracks?: Track[] }) | null;
  selectedArtistId: string | null;
  selectedAlbumId: string | null;
  selectedAlbumMetadata: Partial<Album> | null;
  selectedLibraryTab: 'all' | 'lossless' | 'liked' | 'playlists' | 'local' | 'downloads' | null;
  selectedLanguage: string; // 'All', 'Tamil', 'Hindi', 'Telugu', 'English', 'Punjabi', 'Malayalam'
  searchQuery: string;
  selectedMood: string | null;

  // Modals / Overlays
  isFullscreenPlayerOpen: boolean;
  playerPresentationMode: 'full' | 'mini';
  fullPlayerTab: 'artwork' | 'live-lyrics' | 'recommended';
  isAudioLabOpen: boolean;
  isLyricsOpen: boolean;
  isAICompanionOpen: boolean;
  isSleepTimerOpen: boolean;
  isCommandPaletteOpen: boolean;
  isQueueDrawerOpen: boolean;
  isQualityPanelOpen: boolean;
  isRewindOpen: boolean;
  isAmbientModeOpen: boolean;
  isCreditsModalOpen: boolean;
  creditsTrack: Track | null;

  // Visualizer settings
  visualizerMode: VisualizerMode;
  visualizerIntensity: number; // 0.5 to 2.0
  isVisualizerEnabled: boolean;

  // Layout & Styling
  isSidebarCollapsed: boolean;
  accentColor: string;
  reducedMotion: boolean;
  targetSettingsCategory: string | null;

  // Setters
  setActiveView: (view: MainView, contextId?: string | null) => void;
  openSettings: (category?: string) => void;
  openArtistView: (artistId: string) => void;
  openAlbumView: (albumId: string, metadata?: Partial<Album>) => void;
  openPlaylistView: (playlistId: string, metadata?: Playlist & { tracks?: Track[] }) => void;
  setSelectedLanguage: (lang: string) => void;
  setSearchQuery: (q: string) => void;
  setSelectedMood: (mood: string | null) => void;
  setFullscreenPlayerOpen: (open: boolean) => void;
  setPlayerPresentationMode: (mode: 'full' | 'mini') => void;
  setFullPlayerTab: (tab: 'artwork' | 'live-lyrics' | 'recommended') => void;
  setAudioLabOpen: (open: boolean) => void;
  setLyricsOpen: (open: boolean) => void;
  setAICompanionOpen: (open: boolean) => void;
  setSleepTimerOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setQueueDrawerOpen: (open: boolean) => void;
  setQualityPanelOpen: (open: boolean) => void;
  setRewindOpen: (open: boolean) => void;
  setAmbientModeOpen: (open: boolean) => void;
  openCreditsModal: (track?: Track) => void;
  closeCreditsModal: () => void;
  setVisualizerMode: (mode: VisualizerMode) => void;
  setVisualizerIntensity: (intensity: number) => void;
  toggleVisualizer: () => void;
  toggleSidebar: () => void;
  setAccentColor: (hex: string) => void;
  setReducedMotion: (reduced: boolean) => void;
}

export const useUIStore = create<UIStoreState>((set) => ({
  activeView: 'home',
  previousView: null,
  selectedPlaylistId: null,
  selectedPlaylistMetadata: null,
  selectedArtistId: null,
  selectedAlbumId: null,
  selectedAlbumMetadata: null,
  selectedLibraryTab: null,
  selectedLanguage: 'All',
  searchQuery: '',
  selectedMood: null,

  isFullscreenPlayerOpen: false,
  playerPresentationMode: 'mini',
  fullPlayerTab: 'artwork',
  isAudioLabOpen: false,
  isLyricsOpen: false,
  isAICompanionOpen: false,
  isSleepTimerOpen: false,
  isCommandPaletteOpen: false,
  isQueueDrawerOpen: false,
  isQualityPanelOpen: false,
  isRewindOpen: false,
  isAmbientModeOpen: false,
  isCreditsModalOpen: false,
  creditsTrack: null,

  visualizerMode: 'bars',
  visualizerIntensity: 1.0,
  isVisualizerEnabled: true,

  isSidebarCollapsed: false,
  accentColor: '#00f2fe',
  reducedMotion: false,
  targetSettingsCategory: null,

  setActiveView: (view, contextId = null) => {
    set((state) => {
      const prev = state.activeView !== view ? state.activeView : state.previousView;
      if (view === 'playlist') {
        return { activeView: view, previousView: prev, selectedPlaylistId: contextId, selectedPlaylistMetadata: null };
      } else if (view === 'artist') {
        return { activeView: view, previousView: prev, selectedArtistId: contextId };
      } else if (view === 'album') {
        return { activeView: view, previousView: prev, selectedAlbumId: contextId };
      } else if (view === 'library') {
        return { activeView: view, previousView: prev, selectedLibraryTab: (contextId as any) || null };
      } else if (view === 'downloads') {
        return { activeView: 'library', previousView: prev, selectedLibraryTab: 'downloads' };
      } else if (view === 'studio' || view === 'cutter') {
        return { activeView: 'library', previousView: prev, selectedLibraryTab: 'local' };
      } else if (view === 'social') {
        return { activeView: 'home', previousView: prev };
      } else {
        return { activeView: view, previousView: prev };
      }
    });
  },

  openSettings: (category = 'general') => {
    set({
      activeView: 'settings',
      targetSettingsCategory: category || 'general',
      isFullscreenPlayerOpen: false,
      isQualityPanelOpen: false,
    });
  },

  openArtistView: (artistId: string) => {
    let sanitizedId = artistId;
    if (sanitizedId) {
      try {
        const decoded = decodeURIComponent(sanitizedId);
        // If it's already an official numeric ID like artist_544471__Thaman+S, leave it untouched
        if (!/_\d{3,}__/.test(sanitizedId)) {
          let clean = decoded.replace(/^(artist_|saavn_artist_|itunes_artist_)/, '');
          if (clean.includes('__')) {
            const parts = clean.split('__');
            clean = parts[1] || parts[0];
          }
          const primary = clean.split(/(?:,\s*|\s+(?:feat\.|ft\.|&|with|vs\.|and)\s+)/i)[0].trim();
          const canonical = trackIntelligenceService.resolveArtistAlias(primary);
          sanitizedId = `artist_${encodeURIComponent(canonical)}__${encodeURIComponent(canonical)}`;
        }
      } catch (_) {}
    }
    set((state) => ({
      activeView: 'artist',
      previousView: state.activeView !== 'artist' ? state.activeView : state.previousView,
      selectedArtistId: sanitizedId,
    }));
  },

  openAlbumView: (albumId: string, metadata?: Partial<Album>) => {
    set((state) => ({
      activeView: 'album',
      previousView: state.activeView !== 'album' ? state.activeView : state.previousView,
      selectedAlbumId: albumId,
      selectedAlbumMetadata: metadata || null,
    }));
  },

  openPlaylistView: (playlistId: string, metadata?: Playlist & { tracks?: Track[] }) => {
    set((state) => ({
      activeView: 'playlist',
      previousView: state.activeView !== 'playlist' ? state.activeView : state.previousView,
      selectedPlaylistId: playlistId,
      selectedPlaylistMetadata: metadata || null,
    }));
  },

  setSelectedLanguage: (selectedLanguage) => set({ selectedLanguage }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSelectedMood: (selectedMood) => set({ selectedMood }),

  setFullscreenPlayerOpen: (isFullscreenPlayerOpen) =>
    set({
      isFullscreenPlayerOpen,
      playerPresentationMode: isFullscreenPlayerOpen ? 'full' : 'mini',
    }),
  setPlayerPresentationMode: (mode) =>
    set({
      playerPresentationMode: mode,
      isFullscreenPlayerOpen: mode === 'full',
    }),
  setFullPlayerTab: (fullPlayerTab) => set({ fullPlayerTab }),
  setAudioLabOpen: (isAudioLabOpen) => set({ isAudioLabOpen }),
  setLyricsOpen: (isLyricsOpen) => {
    if (isLyricsOpen) {
      set({
        fullPlayerTab: 'live-lyrics',
        isFullscreenPlayerOpen: true,
        playerPresentationMode: 'full',
      });
    } else {
      set({ isLyricsOpen: false });
    }
  },
  setAICompanionOpen: (isAICompanionOpen) => set({ isAICompanionOpen }),
  setSleepTimerOpen: (isSleepTimerOpen) => set({ isSleepTimerOpen }),
  setCommandPaletteOpen: (isCommandPaletteOpen) => set({ isCommandPaletteOpen }),
  setQueueDrawerOpen: (isQueueDrawerOpen) => set({ isQueueDrawerOpen }),
  setQualityPanelOpen: (isQualityPanelOpen) => set({ isQualityPanelOpen }),
  setRewindOpen: (isRewindOpen: boolean) => set({ isRewindOpen }),
  setAmbientModeOpen: (isAmbientModeOpen: boolean) => set({ isAmbientModeOpen }),
  openCreditsModal: (track?: Track) => set({ isCreditsModalOpen: true, creditsTrack: track || null }),
  closeCreditsModal: () => set({ isCreditsModalOpen: false, creditsTrack: null }),

  setVisualizerMode: (visualizerMode) => set({ visualizerMode }),
  setVisualizerIntensity: (visualizerIntensity) => set({ visualizerIntensity }),
  toggleVisualizer: () => set((state) => ({ isVisualizerEnabled: !state.isVisualizerEnabled })),
  toggleSidebar: () => set((state) => ({ isSidebarCollapsed: !state.isSidebarCollapsed })),
  setAccentColor: (accentColor) => set({ accentColor }),
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
}));
