# AURA MOBILE — FRONTEND ARCHITECTURE

**Document Reference:** `AURA_FRONTEND_ARCHITECTURE.md`  
**Classification:** Frontend Engineering Architecture  
**Platform:** Android (Capacitor 8.5) & Desktop (Tauri 2.12)  
**Technology Stack:** React 18.3.1, TypeScript 5.7.2, Vite 6.1.0, Tailwind CSS 3.4.17, Zustand 5.0.3, Framer Motion 11.18.2  

---

## 1. COMPONENT ARCHITECTURE & VIEW LIFECYCLE

```mermaid
graph TD
    App["App.tsx (Root Error Boundary)"] --> Shell["Shell.tsx (Layout Orchestrator)"]
    
    subgraph LAYOUT["Shell Layout Hierarchy"]
        Header["Header.tsx (Search Bar, Auth, Diagnostics)"]
        MainContent["Main Viewport (Scroll Container)"]
        MobileNav["MobileNav.tsx (Bottom Tab Bar)"]
        MiniPlayer["MiniPlayer.tsx (Persistent Bottom Player)"]
    end

    Shell --> Header
    Shell --> MainContent
    Shell --> MobileNav
    Shell --> MiniPlayer

    subgraph ACTIVE_VIEWS["View Router State (useUIStore.activeView)"]
        HomeView["HomeView.tsx"]
        SearchView["SearchView.tsx"]
        ArtistView["ArtistView.tsx"]
        AlbumView["AlbumView.tsx"]
        LibraryView["LibraryView.tsx"]
        PlaylistView["PlaylistView.tsx"]
        StudioView["LocalMusicStudio.tsx"]
        SettingsView["SettingsView.tsx"]
        DownloadsView["DownloadsView.tsx"]
        ProfileView["ProfileView.tsx"]
    end

    MainContent --> ACTIVE_VIEWS

    subgraph OVERLAYS["Global Modals & Floating Panels"]
        FullscreenPlayer["FullscreenPlayer.tsx (Cinematic View)"]
        AudioLab["AudioLabModal.tsx (10-Band EQ & DSP)"]
        AudioQuality["AudioQualityPanel.tsx (Stream Telemetry)"]
        QueueDrawer["QueueDrawer.tsx (Interactive Queue)"]
        LyricsOverlay["LyricsView.tsx (Synchronized Lyrics)"]
    end

    Shell --> OVERLAYS
```

---

## 2. STATE MANAGEMENT & STORE MATRIX

AURA avoids bloated monolithic state. It uses domain-partitioned Zustand stores with selective subscriptions to prevent unnecessary re-renders during high-frequency audio progress updates (60fps waveform rendering and 10Hz progress updates).

| Store Name | File Path | Scope & Responsibility | High-Frequency State? |
|---|---|---|---|
| **`useAudioStore`** | [`android/src/stores/useAudioStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useAudioStore.ts) | Current track, playback status, duration, volume, repeat, shuffle, active quality report, transaction locks. | Yes (`currentTime`, `duration`, `bufferedSec`) |
| **`useAudioLabStore`** | [`android/src/stores/useAudioLabStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useAudioLabStore.ts) | 10-band EQ gains, BassBoost, Virtualizer, Preamp, custom user presets. | Low (Triggered on slider adjustments) |
| **`useLibraryStore`** | [`android/src/stores/useLibraryStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useLibraryStore.ts) | Liked songs, custom playlists, local file entities, followed artists, sync status. | Low (Triggered on mutation) |
| **`useUIStore`** | [`android/src/stores/useUIStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useUIStore.ts) | Active view navigation, overlay visibility toggles, safe-area inset management. | Low (Navigation events) |
| **`useAuthStore`** | [`android/src/stores/useAuthStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useAuthStore.ts) | Active session, Supabase auth token, user profile metadata, sign-out purging. | Very Low (Auth state changes) |
| **`useRecommendationStore`** | [`android/src/stores/useRecommendationStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useRecommendationStore.ts) | Recommendation shelves, daily mixes, radio seeds, candidate generation status. | Low (Feed refresh) |
| **`useSearchHistoryStore`** | [`android/src/stores/useSearchHistoryStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useSearchHistoryStore.ts) | Recent search queries, chip lists, search frequency weights. | Low (Search queries) |
| **`useBackendDiagnosticsStore`** | [`android/src/stores/useBackendDiagnosticsStore.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useBackendDiagnosticsStore.ts) | Loopback port, token handshake, latency, HTTP request failure metrics. | Medium (Background health checks) |

---

## 3. HIGH-FREQUENCY PLAYBACK SELECTOR ISOLATION

To prevent full-tree re-renders on playback progress updates:
1. `currentTime` and `bufferedSec` are isolated in `MiniPlayer` and `FullscreenPlayer` progress scrubber sub-components.
2. The main view containers (`HomeView`, `SearchView`, `LibraryView`) **never** subscribe to `currentTime`.
3. Track list rows (`TrackRow.tsx`) only subscribe to `isCurrentTrack = currentTrack?.id === track.id` and `isPlaying`.

```tsx
// Optimized Pattern in TrackRow.tsx:
const isCurrentTrack = useAudioStore((s) => s.currentTrack?.id === track.id);
const isPlaying = useAudioStore((s) => s.isPlaying);
// Component will NOT re-render on currentTime updates!
```

---

## 4. DESIGN SYSTEM & MOTION STANDARDS

* **Aesthetics:** Apple Music inspired dark-mode luxury aesthetic with subtle ambient mesh gradients (`var(--aura-bg, #07070a)`).
* **Typography:** Clean SF Pro / Inter font stack with tabular numeric figures (`font-variant-numeric: tabular-nums`) for timestamps and bitrates.
* **Component Styling:** Tailwind CSS utility tokens paired with CSS custom variables for dynamic theme adaptation:
  - `--aura-primary`: `#6366f1` (Indigo/Aura accent)
  - `--safe-area-top`: Device status bar height
  - `--safe-area-bottom`: Gesture navigation bar height
  - `--mini-player-height`: `4rem` (64px)
  - `--mobile-nav-height`: `3.5rem` (56px)
* **Animation Philosophy:** Framer Motion spring physics (`damping: 28, stiffness: 300`) for tactile modal sliding, sheet expansion, and vinyl artwork rotation. Hardware acceleration (`transform3d`, `will-change: transform`) enforced on all moving surfaces.

---

## 5. CRASH PROTECTION & ERROR BOUNDARIES

Every major UI division is shielded by an autonomous `ErrorBoundary`:
1. **Shell Root Boundary:** Catches layout crashes and provides an emergency "Reload AURA" interface without losing user library data.
2. **View Boundary:** If a specific view (e.g. `SocialRoomView`) throws an uncaught error, only that view displays a localized recovery banner; audio playback continues unaffected in the background!
3. **Player Overlay Boundary:** If WebGL or complex SVG visualizers throw in `FullscreenPlayer`, the boundary collapses the modal safely back to `MiniPlayer`.

---

## 6. PLATFORM ABSTRACTION LAYER (`src/platform/`)

The frontend code remains strictly platform-agnostic by dispatching through uniform platform contracts:
- [`platform.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/platform/platform.ts): Detects `isAndroid`, `isTauri`, or `isWeb`.
- [`nativeExoPlayer.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/platform/nativeExoPlayer.ts): Bridges player commands to `AuraExoPlayerPlugin` on Android, while falling back to Web Audio on desktop/browser.
- [`mediaControls.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/platform/mediaControls.ts): Routes metadata to AndroidX Media3 `MediaSession` on Android, and Web MediaSession API on desktop.
- [`downloads.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/platform/downloads.ts): Handles Android MediaStore Downloads vs Desktop File System.
