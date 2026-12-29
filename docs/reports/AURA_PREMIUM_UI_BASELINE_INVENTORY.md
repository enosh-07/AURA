# AURA Mobile — Complete Application Inventory & Architectural Baseline

**Document Type:** Baseline Technical Audit & Feature Inventory  
**Status:** Canonical Baseline — Pre-Transformation Audit  
**Platform:** AURA Mobile (Android 14+, React 18, TypeScript, Capacitor, AndroidX Media3)  
**Date:** October 31, 2026  

---

## 1. Executive Summary & Purpose

This document provides a comprehensive, component-by-component, service-by-service, and flow-by-flow inventory of the entire existing AURA Mobile application prior to the Premium UI Transformation. Every screen, component, service, store, native Android module, playback workflow, and data flow documented herein must be strictly preserved without regression, deletion, or functional degradation.

---

## 2. Inventory of Screens & Navigation Views (`android/src/components/views`)

| View File | Primary Route / Tab | Core Capabilities | Underlying Data Sources & State Stores |
| :--- | :--- | :--- | :--- |
| [`HomeView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/views/HomeView.tsx) | `Home` (`activeTab === 'home'`) | Personalized discovery, Daily Mixes, Discover Weekly, Made for You, Trending Worldwide/India, Recently Played, Quick Play, Music DNA, Hero banner | `useRecommendationStore`, `useAudioStore`, `hybridRecommendation.service`, `musicTrendIntelligence.service` |
| [`SearchView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/views/SearchView.tsx) | `Search` (`activeTab === 'search'`) | Real-time multi-provider search, language filtering (Tamil, Hindi, Telugu, English), Artist Spotlight with Verified badge, Top Songs preview, full album listings, "View Full Discography" CTA | `apiClient`, `useSearchHistoryStore`, `artistDiscography.service` |
| [`LibraryView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/views/LibraryView.tsx) | `Library` (`activeTab === 'library'`) | Playlists, Liked Songs collection, Downloaded music offline filter, Recently Played tracks, Create Playlist, Delete/Rename Playlist, Library sorting | `useLibraryStore`, `useDownloadStore`, `useAudioStore`, IndexedDB (`idbStorage.ts`) |
| [`ArtistView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/views/ArtistView.tsx) | Modal / View (`viewingArtist`) | Full 12-category discography, multi-page JioSaavn/iTunes pagination, canonical deduplication, completeness state badge, biographical intelligence, Top Songs, timeline sorting | `artistDiscography.service`, `apiClient`, `useAudioStore` |
| [`AlbumView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/views/AlbumView.tsx) | Modal / View (`viewingAlbum`) | Full album track listing, album artwork hero, Play All, Shuffle Album, Favorite Album, track duration & metadata, add to queue | `apiClient`, `useLibraryStore`, `useAudioStore` |
| [`PlaylistView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/views/PlaylistView.tsx) | Modal / View (`viewingPlaylist`) | Custom playlist management, track reordering, remove track, Play All, Shuffle, rename, delete playlist | `useLibraryStore`, `useAudioStore` |
| [`DownloadsView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/views/DownloadsView.tsx) | Tab / View (`activeTab === 'downloads'`) | Offline encrypted downloads, storage usage gauge, download progress, delete downloaded track, offline playback delegate | `useDownloadStore`, `downloads.ts`, `filesystem.ts` |
| [`InsightsView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/views/InsightsView.tsx) | View (`activeTab === 'insights'`) | Listening history analytics, monthly listening duration, top genres chart, recent milestones | `useAnalyticsStore`, `userProfile.service`, `listeningEvent.service` |
| [`ProfileView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/views/ProfileView.tsx) | View / Modal (`activeTab === 'profile'`) | User profile settings, avatar upload, Supabase auth state, email/account info, audio preferences link, sign out | `useAuthStore`, `useProfileStore`, `supabaseClient` |
| [`SocialRoomView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/views/SocialRoomView.tsx) | View (`activeTab === 'social'`) | Collaborative listening room, WebSocket synchronization, room host controls, peer chat | `socket.io-client`, `realtimeSync.ts` |
| [`Mp3CutterView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/views/Mp3CutterView.tsx) | Studio Tool (`activeTab === 'cutter'`) | Local audio waveform trimming, ringtone creator, export trimmed MP3/WAV | `audioCutter.service`, `pcmDecoder.service` |

---

## 3. Inventory of Playback & Audio Components (`android/src/components/player`, `audioLab`)

| Component File | Role | Preserved Capabilities |
| :--- | :--- | :--- |
| [`FullscreenPlayer.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/player/FullscreenPlayer.tsx) | Fullscreen Now Playing screen | Adaptive artwork backdrop, seek bar, time display, Play/Pause/Prev/Next, Shuffle/Repeat, Like, Heart animation, lyrics/queue/audio quality toggles |
| [`MiniPlayer.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/player/MiniPlayer.tsx) | Persistent floating player | Visible above bottom navigation, artwork thumbnail, track title, artist, progress line, play/pause, skip next, expand gesture |
| [`QueueDrawer.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/player/QueueDrawer.tsx) | Interactive queue drawer | Drag-and-drop reordering, remove from queue, User Priority vs Context Queue vs Radio queue segregation |
| [`AudioQualityPanel.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/player/AudioQualityPanel.tsx) | Stream quality selector | Data Saver (96kbps), Standard (160kbps), High (320kbps), Lossless (FLAC), stream telemetry, codec inspector |
| [`WaveformBar.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/player/WaveformBar.tsx) | Scrubber & waveform | Audio position seeking, buffer progress bar, buffered chunks visualization |
| [`LyricsView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/lyrics/LyricsView.tsx) | Lyrics experience | 3-way language mode (`Original`, `English`, `Dual`), synchronized LRC line highlighting, automatic scrolling, click-to-seek, provenance attribution |
| [`AudioLabModal.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/audioLab/AudioLabModal.tsx) | Advanced DSP & Audio Lab | 10-band graphic equalizer, preamp gain, system & custom presets, A/B comparison, real-time frequency visualizer, output device telemetry |
| [`VisualizerCanvas.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/visualizer/VisualizerCanvas.tsx) | Audio visualizer | Web Audio AnalyserNode canvas rendering, frequency spectrum, waveform oscilloscope |

---

## 4. Inventory of Core State Stores (`android/src/stores`)

| Store Name | File Path | Authoritative Responsibilities |
| :--- | :--- | :--- |
| `useAudioStore` | [`useAudioStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useAudioStore.ts) | Primary playback state (currentTrack, isPlaying, progress, duration, volume, queue, shuffle, repeat, lyricsMode, audioQuality) |
| `useLibraryStore` | [`useLibraryStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useLibraryStore.ts) | User playlists, liked tracks (`favoriteTrackIds`), custom collections, SQLite & IndexedDB persistence |
| `useRecommendationStore` | [`useRecommendationStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useRecommendationStore.ts) | Multi-feed recommendation state, candidate pools, Daily Mixes, Discover Weekly, trending cache |
| `useAudioLabStore` | [`useAudioLabStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useAudioLabStore.ts) | EQ gains (10 bands), active preset, preamp, crossfade duration, spatial audio toggles |
| `useAuthStore` | [`useAuthStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useAuthStore.ts) | Supabase session, user token, Google OAuth loopback handling, anonymous guest migration |
| `useDownloadStore` | [`useDownloadStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useDownloadStore.ts) | Downloaded tracks registry, encrypted offline paths, downloading queue, storage quotas |
| `useDeviceStore` | [`useDeviceStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useDeviceStore.ts) | LAN & Bluetooth playback target discovery, active audio output routing |
| `useUIStore` | [`useUIStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useUIStore.ts) | Active modal states, theme preferences, toast notifications, navigation drawer |
| `useSearchHistoryStore` | [`useSearchHistoryStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useSearchHistoryStore.ts) | Recent search terms, suggestion caching, search clearing |

---

## 5. Inventory of Services & API Integrations (`android/src/services`)

| Service | Primary Functions |
| :--- | :--- |
| [`apiClient.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/apiClient.ts) | Unified API gateway for JioSaavn, iTunes, LRCLIB, lyrics, artist/album metadata, stream resolution |
| [`artistDiscography.service.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/artistDiscography.service.ts) | Deep multi-page discography pagination, canonical deduplication, 12 release categories, completeness tracking |
| [`lyricsTranslation.service.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/lyricsTranslation.service.ts) | Universal English lyrics translation, 11-script Unicode detection, 1:1 LRC timestamp preservation, mode switching |
| [`lyricsService.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/lyricsService.ts) | Fallback chain: Local embedded → LRCLIB get → LRCLIB search → JioSaavn lyrics → Cache |
| [`hybridRecommendation.service.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/hybridRecommendation.service.ts) | Spotify-inspired hybrid recommendation engine: taste profile matching + popularity scoring + diversity constraints |
| [`musicTrendIntelligence.service.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/musicTrendIntelligence.service.ts) | Regional and global trend monitoring, top charts, viral tracks, breakthrough artists |
| [`radio.service.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/radio.service.ts) | Infinite Song Radio: seed resolution, continuous queue replenishment, artist diversity caps, deduplication |
| [`queueManager.service.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/queueManager.service.ts) | Dual-queue architecture: User Priority Queue (Play Next) + Context Queue (Album/Playlist) + Radio stream |
| [`listeningEvent.service.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/listeningEvent.service.ts) | Event emission: TRACK_START, TRACK_PLAY_PROGRESS (30s milestone), TRACK_COMPLETE, TRACK_SKIP |
| [`userTasteProfile.service.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/userTasteProfile.service.ts) | Evolving user taste vector: genre affinities, artist weights, acoustic preference centroid |

---

## 6. Inventory of Native Android Modules (`android/android/app/src/main/java/com/aura/app`)

| Native File | Responsibility | Integration Bridge |
| :--- | :--- | :--- |
| `AuraExoPlayerPlugin.java` | AndroidX Media3 ExoPlayer wrapper for lossless gapless audio playback | `@capacitor/core` plugin interface |
| `AuraPlaybackService.java` | Android MediaSessionService, lockscreen notification controls, background audio lifecycle | Android Media3 `MediaSession` |
| `AuraAudioEffectsManager.java` | Hardware Equalizer and BassBoost audio effect pipeline | Android `android.media.audiofx` |
| `AuraDatabaseHelper.java` | Native SQLite persistent database for offline tracks and play count telemetry | Android SQLite |
| `AuraEmbeddedServer.java` | High-speed local embedded HTTP server for decrypted offline stream streaming | Android embedded loopback server |
| `MainActivity.java` | Capacitor bridge activity, edge-to-edge window insets, deep link dispatcher | Android Activity |

---

## 7. Inventory of Existing Automated Tests (`android/tests`)

25 Test Suites encompassing 290 individual tests:
1. `apiClient.test.ts`
2. `artistDiscographyRecovery.test.ts` (13 tests)
3. `artworkHelper.test.ts`
4. `audioQualityAndEqualizerPipeline.test.ts`
5. `brandingAttributionAudit.test.ts`
6. `bulkFeatureValidation.test.ts`
7. `dualDownloadSystem.test.ts`
8. `fullscreenPlayerHookStability.test.ts`
9. `googleAuthOAuthFlow.test.ts`
10. `homeDataAndHistory.test.ts`
11. `infiniteSongRadio.test.ts` (20 tests)
12. `lyricsPipeline.test.ts`
13. `lyricsTranslation.test.ts` (12 tests)
14. `multiLanguageAndMoodRecommendations.test.ts`
15. `musicDiscoverySystem.test.ts`
16. `personalizedRecommendationEngineV2.test.ts`
17. `playbackProgressionAndStability.test.ts`
18. `queueManager.test.ts`
19. `recommendationEngine.test.ts`
20. `searchHistoryAndDiscography.test.ts`
21. `securityRemediation.test.ts`
22. `simpleEqualizer.test.ts`
23. `streamResolver.test.ts`
24. `themeService.test.ts`
25. `twelveFeaturesCoordination.test.ts`

---

## 8. Feature Preservation Imperatives

1. **Zero Playback Engine Mutation:** Under no circumstances will native Media3 ExoPlayer or `AudioEngine.ts` be altered or bypassed.
2. **Zero Route Loss:** Every screen and modal (`Home`, `Search`, `Library`, `Artist`, `Album`, `Playlist`, `Downloads`, `Insights`, `Profile`, `AudioLab`, `Lyrics`) remains fully routable.
3. **Additive UI Architecture:** All visual styling will be composed using shared, modular design components layered over existing business logic.
