# AURA MOBILE — TRACK SELECTION FAILURE ROOT CAUSE REPORT

**Date:** November 7, 2026  
**Priority:** P0 — Core Playback Integrity  
**Target Hardware:** Realme C67 (`RMX3750` / `RE58B1L1`), Android 14 (API 34)  
**Media Framework:** AndroidX Media3 (ExoPlayer 1.5.1 + MediaSessionService)  
**Author:** Principal Software Architect & QA Lead

---

## 1. EXECUTIVE SUMMARY

During testing on physical Android devices, users observed that when selecting a specific track from an Album page, Artist page, or Search result, AURA frequently and immediately switched to another track (usually the next track in the album or context queue).

This forensic investigation traced the full selection lifecycle across the entire stack:
```
UI Tap (TrackRow)
  → useAudioStore.playTrack(selectedTrack, playlistContext)
  → PlaybackCoordinator.requestPlayback(selectedTrack)
  → QueueManager.play(selectedTrack, sourceTracks)
  → useAudioStore.executePlayTrackInternal(selectedTrack)
  → AudioEngine.playTrack(selectedTrack)
  → NativeExoPlayer.load(selectedTrack)
  → AuraExoPlayerPlugin.loadIntoPlayer(selectedTrack)
  → ExoPlayer.clearMediaItems() & setMediaItem(selectedTrack) & prepare() & play()
  → Native Event Emission (STATE_ENDED / onMediaItemTransition)
  → PlaybackCoordinator Listener Callback
  → Unintended Queue Advance to Upcoming Track
```

Three distinct root causes were identified that conspired to produce the track-switching defect.

---

## 2. FORENSIC ROOT CAUSE ANALYSIS

### Root Cause 1: `player.clearMediaItems()` Emits False `Player.STATE_ENDED`
- **Location:** `android/android/app/src/main/java/com/aura/app/AuraExoPlayerPlugin.java`, lines 152–154 and 757–761.
- **Mechanism:**
  When a user selects Track B while Track A is playing, `AuraExoPlayerPlugin.loadIntoPlayer` executes:
  ```java
  player.clearMediaItems();
  player.setMediaItem(mediaItem);
  player.prepare();
  ```
  In AndroidX Media3 / ExoPlayer, invoking `clearMediaItems()` while the player is running causes ExoPlayer's state machine to transition from `STATE_READY`/`STATE_BUFFERING` into `Player.STATE_ENDED` because the playlist was drained of media items.
- **Failure Chain:**
  1. `onPlaybackStateChanged(Player.STATE_ENDED)` is received by `AuraPlaybackService`.
  2. `AuraExoPlayerPlugin.notifyPlaybackState(Player.STATE_ENDED)` forwards `trackEnded` across the Capacitor bridge to JavaScript.
  3. JavaScript's `playbackCoordinator.handleTrackEnded()` receives this event.
  4. The coordinator interprets this as the *newly selected Track B having finished naturally*.
  5. It immediately invokes `queueManager.advanceNextTrack('natural')`, which advances the queue to Track C and starts playing Track C!
- **Result:** The user selects Track B, but Track B is instantly superseded by Track C within 50 milliseconds.

---

### Root Cause 2: Native Lookahead Synchronization Over-Triggering on `MEDIA_ITEM_TRANSITION_REASON_SEEK` (Reason 2)
- **Location:** `android/src/services/playbackCoordinator.service.ts`, lines 115–118.
- **Mechanism:**
  ```typescript
  if (event.reason === 1 || event.reason === 2) {
    this.syncNativeLookaheadTransition(event.reason === 1 ? 'auto' : 'seek');
  }
  ```
- **Failure Chain:**
  1. In ExoPlayer, `MEDIA_ITEM_TRANSITION_REASON_SEEK` (Reason 2) is fired whenever `player.seekTo(...)` is called, including initial seek offsets during `load()`, or when internal timeline updates occur.
  2. `syncNativeLookaheadTransition` was executed on Reason 2.
  3. `syncNativeLookaheadTransition` immediately read `queueManager.getNextUpcomingTrack()` and forced `useAudioStore.setState({ currentTrack: upcomingTrack })`.
  4. Reason 2 is a seek within the active item, NOT a natural transition to the lookahead item. Treating Reason 2 as a lookahead transition caused the frontend state to jump forward to the next track.

---

### Root Cause 3: QueueManager Index Resolution Fallback to Index 0
- **Location:** `android/src/services/queueManager.service.ts`, lines 212–213.
- **Mechanism:**
  ```typescript
  const foundIdx = this.contextQueue.findIndex((t) => t.id === track.id);
  this.contextIndex = foundIdx !== -1 ? foundIdx : 0;
  ```
- **Failure Chain:**
  1. When songs are harvested from online APIs (e.g. JioSaavn or iTunes), track IDs may differ in prefixes (e.g. `saavn_12345` vs `12345`) or between canonical and provider-specific entities.
  2. When `foundIdx === -1`, the code defaulted `this.contextIndex = 0`.
  3. Index 0 in an album is the *first* track, not the track the user tapped.
  4. Subsequent lookahead calculations (`getNextUpcomingTrack()`) were computed relative to index 0, immediately preparing and advancing to index 1 rather than the user's selected track index.

---

### Root Cause 4: Missing `mediaId` in Native `MediaItem.Builder`
- **Location:** `AuraExoPlayerPlugin.java`, lines 143–146.
- **Mechanism:**
  `MediaItem.Builder()` did not call `.setMediaId(trackId)`.
  As a result, `mediaItem.mediaId` was an empty string. The native layer could not confirm whether an incoming transition event belonged to the requested track, the lookahead track, or an orphaned previous track.

---

## 3. REMEDIATION BLUEPRINT

1. **Suppress False `STATE_ENDED` During Explicit Track Load:**
   Introduce an atomic loading guard in `AuraExoPlayerPlugin.java`. Discard any transient `STATE_ENDED` notifications emitted as a side-effect of `player.clearMediaItems()` during `load()`.
2. **Bind Canonical `mediaId` to Every `MediaItem`:**
   Pass canonical `mediaId` from `AudioEngine` through `NativeExoPlayer.load()` and `setNextMediaItem()`, setting `.setMediaId(mediaId)` in Java.
3. **Strict Transition Reason Filtering in PlaybackCoordinator:**
   - Reason 3 (`PLAYLIST_CHANGED`): Manual track selection starting. Authoritative verification of active track. Never advance queue.
   - Reason 1 (`AUTO`): Natural lookahead transition. Only advance queue if `event.mediaId` matches `upcomingTrack.id` or `event.mediaId !== currentTrack.id`.
   - Reason 2 (`SEEK`): Intra-track seek. Never advance queue.
4. **Debounce Dying `trackEnded` Events:**
   Ignore any `handleTrackEnded` events arriving within 1200ms of an explicit manual track selection.
5. **Canonical Equivalence Matching in QueueManager:**
   Resolve `contextIndex` using `trackIntelligenceService.areTracksEquivalent(t, track)` if exact ID match fails, preventing fallback to index 0.

