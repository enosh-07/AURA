# AURA Mobile — Catalogue Identity & Canonical Model Validation

## Executive Summary
This document validates the canonical catalogue identity model implemented in AURA Mobile. The catalogue architecture ensures that music metadata, recommendation vectors, and UI representation remain unified under the AURA brand, completely decoupled from provider-specific playback stream mechanics.

---

## 1. Canonical Identity Layer

```mermaid
classDiagram
    class CanonicalTrack {
        +String canonical_track_id
        +String title
        +String clean_title
        +String artist
        +String album
        +Number duration
        +String language
        +Map provider_ids
        +Map audio_sources
    }

    class AudioSource {
        +String provider
        +String url
        +String qualityTier
        +Number bitrate
        +String codec
        +Boolean isFullLength
    }

    class PlaybackTransaction {
        +Number requestId
        +String canonicalTrackId
        +String resolvedMediaId
        +String nativeMediaId
        +String activeTrackId
    }

    CanonicalTrack "1" *-- "many" AudioSource : resolves to
    CanonicalTrack "1" ..> "1" PlaybackTransaction : initiates
```

### 1.1 Canonical Matching Rules (`trackIntelligence.service.ts`)
1. **Title Normalisation**: Strips standard noise patterns (e.g., `(Official Video)`, `[Lyrics]`, `(From "Movie")`, `- Remastered`).
2. **Primary Artist Matching**: Identifies collaborating artists and extracts primary artist tokens to prevent false deduplication.
3. **Duration Tolerance Window**: Enforces strict `DURATION_TOLERANCE_SEC = 3` boundary. Tracks with identical titles but different lengths (e.g., album edit vs radio cut) are never merged.
4. **Multi-Source Association**: Maps provider keys (`saavn`, `itunes`, `local`, `aura`) into `provider_ids`, enabling the stream resolver to select the best playable stream without changing the track's public AURA identity.

---

## 2. End-to-End Verification of Track Identity Across Layers

| Lifecycle Stage | Authoritative Component | Identity Verified |
| :--- | :--- | :--- |
| **1. User Tap** | `TrackRow.tsx` / `ArtistView.tsx` | Captures original `Track` object and canonical track ID. |
| **2. Request ID** | `playbackCoordinator.service.ts` | Generates monotonic `activeRequestId` and updates `lastManualSelectionTimestamp`. |
| **3. Queue Planning** | `queueManager.service.ts` | Resolves index via exact match or canonical equivalence (`areTracksEquivalent`). Guarantees `contextQueue[contextIndex]` is the user's chosen track. |
| **4. Stream Resolution** | `streamResolver.service.ts` | Resolves eligible stream URL matching network profile and requested quality. |
| **5. Native Load** | `AuraExoPlayerPlugin.java` | Sets `.setMediaId(track.id)` on `MediaItem.Builder` and arms `isExplicitlyLoading = true`. |
| **6. ExoPlayer Play** | AndroidX Media3 `ExoPlayer` | Prepares and plays stream. Playlist reset does not fire premature `trackEnded`. |
| **7. Native Transition** | `AuraPlaybackService.java` | Emits `onMediaItemTransition(reason, mediaId)`. Evaluates whether event targets upcoming track before advancing. |
| **8. React State Update** | `useAudioStore.ts` | Updates `currentTrack`, mini-player, and lock screen metadata synchronously. |
| **9. Row Highlighting** | `TrackRow.tsx` | Matches active track via exact ID, canonical ID, or acoustic equivalence. |

---

## 3. Boundary Condition Validation
- **Search Results vs Album Tracks**: Selecting a track from search results and later selecting an album track with the same song title correctly updates both the mini-player and the specific row.
- **Provider Fallback**: When an iTunes preview track is played, it displays as an authentic AURA Online Preview without altering artist discography statistics or playlist sequence.
- **Lookahead Continuity**: Seamless lookahead playback transition triggers `syncNativeLookaheadTransition` only when Media3 completes the active track naturally (`reason = 1`), preserving lossless and high-quality buffering uninterrupted.

