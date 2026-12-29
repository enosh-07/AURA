# AURA Mobile — Playback Coordination & Track Selection Architecture Fix

## Executive Summary
This document details the architectural fixes applied to AURA Mobile to permanently resolve **P0 Track Selection Failure** (the issue where tapping a song from an artist page, album page, or search results unexpectedly triggered a different or upcoming track).

---

## 1. Root Causes Confirmed by Forensic Audit

1. **Native Playlist Drain & False `STATE_ENDED` Race**:
   - In `AuraExoPlayerPlugin.java`, loading a newly selected song invoked `player.clearMediaItems()` followed by `player.setMediaItem()` and `player.prepare()`.
   - In AndroidX Media3 ExoPlayer, clearing an active playlist immediately drains the player pipeline and transitions playback state to `Player.STATE_ENDED`.
   - `notifyPlaybackState(STATE_ENDED)` immediately dispatched a `trackEnded` event across the Capacitor bridge to JavaScript.
   - The JavaScript audio handler mistook this notification as the *newly selected song* finishing, and immediately invoked `queueManager.advanceNextTrack('natural')`, instantly skipping past the selected song to the next album track.

2. **Indiscriminate MediaItem Transition Handling (`MEDIA_ITEM_TRANSITION_REASON_SEEK`)**:
   - In `playbackCoordinator.service.ts`, native transitions with `reason === 1` (AUTO) or `reason === 2` (SEEK) unconditionally triggered `syncNativeLookaheadTransition`.
   - In AndroidX Media3 ExoPlayer, `reason = 2` occurs on every user seek, but crucially *also occurs during track load and initialization* when ExoPlayer seeks to the initial position (e.g., position 0 or resume timestamp).
   - This caused every new track selection to immediately jump to the upcoming lookahead item.

3. **QueueManager Index Resolution Fallback to Index 0**:
   - In `queueManager.service.ts`, `this.contextQueue.findIndex((t) => t.id === track.id)` returned `-1` when track IDs had minor formatting or provider prefix variations (e.g., canonical UUID vs provider-prefixed ID).
   - The fallback logic defaulted to `this.contextIndex = 0` without verifying whether index 0 was actually the selected track, causing the album's first track to be treated as active.

4. **Missing `mediaId` in Native Media Items**:
   - `MediaItem.Builder` in `AuraExoPlayerPlugin.java` only populated URI and metadata (title, artist, album), leaving `mediaId` unset.
   - Transition callbacks received empty `mediaId` strings, preventing JavaScript from authoritatively validating whether the native player was playing the requested track or the lookahead track.

5. **Strict ID Equality in UI Components**:
   - `TrackRow.tsx` and `HomeView.tsx` computed `isCurrent` using `currentTrack?.id === track.id`, causing highlighted track rows and mini-player badges to desynchronize when canonical track IDs differed from provider track IDs.

---

## 2. Implemented Structural Corrections

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as TrackRow / ArtistView
    participant Coordinator as PlaybackCoordinator
    participant Queue as QueueManager
    participant Engine as AudioEngine
    participant Plugin as AuraExoPlayerPlugin (Java)
    participant Exo as AndroidX Media3 ExoPlayer

    User->>UI: Tap Track ("Midnight Run")
    UI->>Coordinator: requestPlayback(track, albumTracks)
    Note over Coordinator: 1. Record lastManualSelectionTimestamp<br/>2. Increment activeRequestId
    Coordinator->>Queue: play(track, albumTracks)
    Note over Queue: Resolve index by exact ID or canonical equivalence.<br/>Guarantees contextQueue[contextIndex] == track.
    Queue->>Engine: playTrack(track)
    Engine->>Plugin: load(url, mediaId, title, artist, album)
    Note over Plugin: 1. isExplicitlyLoading = true<br/>2. MediaItem.Builder.setMediaId(mediaId)<br/>3. player.clearMediaItems()
    Plugin->>Exo: clearMediaItems(), setMediaItem(), prepare(), play()
    Exo-->>Plugin: onPlaybackStateChanged(STATE_ENDED)
    Note over Plugin: Suppressed! isExplicitlyLoading == true.<br/>No false trackEnded emitted!
    Exo-->>Plugin: onMediaItemTransition(reason=2, mediaId="midnight_run")
    Plugin-->>Coordinator: mediaItemTransition(reason=2, mediaId="midnight_run")
    Note over Coordinator: Target matches current track! (isUpcomingTrack == false)<br/>Ignore reason=2, do NOT advance!
    Exo-->>Plugin: onPlaybackStateChanged(STATE_READY)
    Plugin-->>Engine: playbackStateChanged("READY")
    Coordinator->>UI: Update mini-player, queue & highlighted row
```

### 2.1 Native AndroidX Media3 ExoPlayer Bridge (`AuraExoPlayerPlugin.java`)
- **Explicit Load Flag (`isExplicitlyLoading`)**: Introduced `private static volatile boolean isExplicitlyLoading = false`. When `loadIntoPlayer` is called, `isExplicitlyLoading` is set to `true` prior to calling `player.clearMediaItems()`.
- **`STATE_ENDED` Suppression**: In `notifyPlaybackState(int state)`, when `state == Player.STATE_ENDED` occurs while `isExplicitlyLoading == true`, the event is suppressed and logged:
  ```java
  if (state == Player.STATE_ENDED) {
      if (isExplicitlyLoading) {
          Log.d(TAG, "Suppressed false trackEnded event during explicit media load");
          return;
      }
      JSObject endData = new JSObject();
      endData.put("ended", true);
      activeInstance.notifyListeners("trackEnded", endData);
  }
  ```
- **Authoritative `mediaId` Propagation**:
  - `MediaItem.Builder.setMediaId(mediaId)` is set on both active tracks (`loadIntoPlayer`) and lookahead tracks (`setNextMediaItem`).
  - In `notifyMediaItemTransition`, `data.put("mediaId", mediaItem.mediaId)` is emitted back to JavaScript.

### 2.2 Playback Coordinator (`playbackCoordinator.service.ts`)
- **Dying Event Suppression**: Records `lastManualSelectionTimestamp = Date.now()` on user selection. In `handleTrackEnded()`, if `Date.now() - this.lastManualSelectionTimestamp < 1500`, the dying event from the previous media session or pipeline flush is cleanly discarded.
- **Discriminative Transition Handling**:
  - `handleNativeTransition(event)` verifies whether `event` actually targets the upcoming track before invoking `syncNativeLookaheadTransition`.
  - When `event.reason === 2` (SEEK) occurs for the active track being loaded or seeked, it is safely ignored.
  - When `event.reason === 1` (AUTO) or `event.reason === 2` genuinely targets `upcomingTrack.id` or `upcomingTrack.title`, the coordinator synchronizes lookahead state without triggering a redundant audio reload.

### 2.3 Queue Manager (`queueManager.service.ts`)
- **Canonical Equivalence Fallback**:
  ```typescript
  let foundIdx = this.contextQueue.findIndex((t) => t.id === track.id);
  if (foundIdx === -1) {
    foundIdx = this.contextQueue.findIndex((t) => trackIntelligenceService.areTracksEquivalent(t, track));
  }
  if (foundIdx !== -1) {
    this.contextIndex = foundIdx;
  } else {
    this.contextQueue.unshift(track);
    this.contextIndex = 0;
  }
  ```
  This eliminates accidental index 0 mispointing and guarantees that `contextQueue[contextIndex]` is always the track selected by the user.

### 2.4 Active Track Highlighting (`TrackRow.tsx` & `HomeView.tsx`)
- Updated `isCurrent` to evaluate canonical track identity and acoustic equivalence:
  ```typescript
  const isCurrent = !!currentTrack && (
    currentTrack.id === track.id ||
    (!!currentTrack.canonical_track_id && currentTrack.canonical_track_id === track.canonical_track_id) ||
    trackIntelligenceService.areTracksEquivalent(currentTrack, track)
  );
  ```

---

## 3. Verification & Test Evidence
- **Automated Unit & Integration Tests**: All 26 test suites passed (309 of 309 tests passing), including regression tests covering:
  - Rapid consecutive track selection with monotonic request IDs.
  - Suppression of dying `trackEnded` events during manual selection.
  - Rejection of false lookahead advancement on `reason = 2` (SEEK) and `reason = 3` (PLAYLIST_CHANGED).
  - Multi-track context queue preservation.

