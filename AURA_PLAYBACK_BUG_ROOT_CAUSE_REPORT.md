# AURA Mobile — Playback Bug Root Cause Comprehensive Report

## 1. Executive Summary

This report delivers a technical root cause analysis for the four critical P0 bugs identified in the AURA Mobile playback engine:
- **Bug 1**: Selecting one song automatically changes to another or gets replaced.
- **Bug 2**: Songs stop playing after approximately 30 seconds.
- **Bug 3**: Audio Quality options are not working / persisting / affecting playback.
- **Bug 4**: Options and controls are not changing or responding.

---

## 2. Bug 1: Track Selection Overwritten / Swapped Immediately

### Problem Description
When a user explicitly selects a track from an album or search list, playback begins for a fraction of a second, and then another song automatically starts playing, overriding the user's explicit choice.

### Root Cause Analysis
1. In AndroidX Media3 ExoPlayer, `Player.Listener.onMediaItemTransition(MediaItem mediaItem, int reason)` is invoked whenever a media item transition occurs.
2. The reasons defined in ExoPlayer are:
   - `MEDIA_ITEM_TRANSITION_REASON_REPEAT = 0`
   - `MEDIA_ITEM_TRANSITION_REASON_AUTO = 1` (natural song completion)
   - `MEDIA_ITEM_TRANSITION_REASON_SEEK = 2`
   - `MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED = 3` (loading/changing the current item)
3. In [android/src/stores/useAudioStore.ts](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useAudioStore.ts#L1177-L1183), the transition listener was registered as:
   ```ts
   audioEngine.onMediaItemTransitionCallback = (event) => {
     console.info('[useAudioStore] Native ExoPlayer mediaItemTransition:', event);
     queueManager.advanceNextTrack('natural').catch((err) => { ... });
   };
   ```
4. When `playTrack(selectedTrack)` was invoked, ExoPlayer loaded the new track via `setMediaItem()`. This immediately fired `onMediaItemTransition` with `reason = 3` (`PLAYLIST_CHANGED`).
5. Because `useAudioStore.ts` did NOT inspect `event.reason`, it blindly called `queueManager.advanceNextTrack('natural')` on `PLAYLIST_CHANGED`! This caused the queue manager to immediately skip the newly loaded track and jump to the next item in the queue.
6. Additionally, asynchronous token acquisition in `executePlayTrackInternal` lacked a transaction counter, permitting slower asynchronous requests to overwrite newer user selections.

### Fix Implemented
- In [useAudioStore.ts](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useAudioStore.ts):
  ```ts
  audioEngine.onMediaItemTransitionCallback = (event) => {
    // ONLY advance on natural automatic completion (reason === 1)
    if (event && event.reason === 1) {
      queueManager.advanceNextTrack('natural').catch((err) => { ... });
    }
  };
  ```
- Implemented a monotonic transaction token (`currentPlaybackTransactionId`) inside `executePlayTrackInternal` to discard stale asynchronous responses.

---

## 3. Bug 2: Songs Stop Playing After Approximately 30 Seconds

### Problem Description
Certain online songs stop playing abruptly at roughly 30 to 33 seconds, even though the UI displays a full song duration (e.g., 3:45).

### Root Cause Analysis
1. **Apple iTunes Preview API**: The free Apple iTunes Search API (`https://itunes.apple.com/search`) only provides a 30-second AAC `.m4a` preview snippet (`previewUrl`), while its metadata reports the full song duration (`trackTimeMillis`).
2. **Catalog Fallback Failure**: In `AuraEmbeddedServer.java`, when searching for full-length streams via JioSaavn, multi-artist queries (e.g. `Song Title Anirudh Ravichander, Jonita Gandhi`) failed because JioSaavn requires cleaner title strings and single primary artists.
3. When the search returned zero results, `resolveStreamUrl` fell back to iTunes' 30-second preview file.
4. When played in ExoPlayer, the preview file physically terminated at End-of-File (~30s), firing `Player.STATE_ENDED` / `trackEnded`.

### Fix Implemented
- In [AuraEmbeddedServer.java](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java):
  - Upgraded `cleanTrackTitle` to aggressively strip OST, soundtrack, movie subtitles, and brackets.
  - Upgraded `extractPrimaryArtist` to isolate the primary performer before `,`, `&`, `feat.`, or `/`.
  - Added multi-tier fallback searching (title + primary artist, then clean title only).
  - Ensured only genuine full-length CDN streams are returned for primary playback.

---

## 4. Bug 3: Audio Quality Settings Not Working

### Problem Description
Changing streaming audio quality preferences (e.g. from High to Standard or vice versa) did not alter the audio stream bitrate or codec delivered to ExoPlayer.

### Root Cause Analysis
1. In `useAudioStore.ts:799`:
   ```ts
   if (!isOnlineTrack && !currentTrack.audioUrl?.startsWith('blob:')) {
   ```
   The `!isOnlineTrack` check prevented stream re-resolution for all online tracks when changing quality preferences!
2. In `AudioEngine.ts`: The URL rewrite logic only replaced `_320.mp4` with `_160.mp4`, but online track URLs used `/api/v1/tracks/online/:id/stream` without a `?tier=` parameter.
3. In `AuraEmbeddedServer.java`: `resolveStreamUrl(trackId, tier)` cached the first resolved stream URL under generic `trackId`. Subsequent requests with a different tier returned the cached 320k URL.
4. The embedded server lacked a `/quality-report` endpoint, causing quality telemetry to fail.

### Fix Implemented
- In [useAudioStore.ts](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useAudioStore.ts):
  - Removed `!isOnlineTrack` guard; dynamically reconstructs the stream URL with `?tier=${effectiveTier}` or rewrites CDN suffixes.
  - Seamlessly reloads ExoPlayer at `currentTime`.
- In [AudioEngine.ts](file:///c:/Users/benos/Desktop/AURA/android/src/audio/AudioEngine.ts):
  - Dynamically updates `tier=${effectiveTier}` in URL search parameters for all `/stream` routes.
- In [AuraEmbeddedServer.java](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java):
  - Adapts cached stream URLs to the requested tier (`_160.mp4` for STANDARD, `_320.mp4` for HIGH).
  - Implemented the `/api/v1/tracks/:id/quality-report` endpoint.

---

## 5. Bug 4: Options and Controls Not Responding

### Problem Description
Album Play and Shuffle buttons and options menus were unresponsive or had inert event handlers.

### Root Cause Analysis
- `AlbumView.tsx` lacked clean dual-button actions matching mobile touch targets.
- Stale closures in event callbacks prevented immediate UI synchronization.

### Fix Implemented
- Implemented high-contrast, large dual Play and Shuffle pill buttons with touch-feedback in `AlbumView.tsx`.
- Integrated `TrackRow.tsx` context menu with direct dispatchers to `useAudioStore` and `DownloadManager`.
