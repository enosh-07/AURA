# AURA Mobile — Track Selection and Queue Integrity Fix Report

## 1. Problem Statement

When selecting an individual song from search results, an album view, or a playlist, a different song would immediately begin playing, or the selected song would be replaced after starting for a fraction of a second.

---

## 2. Root Cause Audit

### The Transition Reason Bug
In [useAudioStore.ts:1177](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useAudioStore.ts#L1177):
```ts
audioEngine.onMediaItemTransitionCallback = (event) => {
  console.info('[useAudioStore] Native ExoPlayer mediaItemTransition:', event);
  queueManager.advanceNextTrack('natural').catch((err) => { ... });
};
```
Whenever any track is loaded into ExoPlayer via `setMediaItem()` (which happens when a user clicks a track), ExoPlayer emits `onMediaItemTransition` with `reason = 3` (`MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED`).

Because the listener unconditionally called `queueManager.advanceNextTrack('natural')`, every manual track selection immediately advanced the queue to the *next* track, skipping the user's selected song!

### Asynchronous Race Conditions
Fast consecutive clicks could trigger multiple asynchronous token resolutions. If an earlier request resolved after a newer selection, the earlier request overwrote the active track.

---

## 3. Engineering Fixes

### 1. Guard MediaItemTransition by Reason
In [useAudioStore.ts](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useAudioStore.ts):
```ts
audioEngine.onMediaItemTransitionCallback = (event) => {
  console.info('[useAudioStore] Native ExoPlayer mediaItemTransition:', event);
  // CRITICAL FIX: Only advance naturally when ExoPlayer signals automatic progression (reason = 1: MEDIA_ITEM_TRANSITION_REASON_AUTO).
  // Reason 3 = PLAYLIST_CHANGED (manual selection/setMediaItem - DO NOT ADVANCE)
  // Reason 2 = SEEK
  // Reason 0 = REPEAT
  if (event && event.reason === 1) {
    queueManager.advanceNextTrack('natural').catch((err) => {
      console.warn('[useAudioStore] Error advancing track on natural mediaItemTransition:', err);
    });
  }
};
```

### 2. Monotonic Transaction Lock in `executePlayTrackInternal`
- Introduced `let currentPlaybackTransactionId = 0`.
- Each invocation generates a unique transaction token `const transactionId = ++currentPlaybackTransactionId`.
- At every asynchronous boundary (local file verification, stream token acquisition, and ExoPlayer load), the transaction ID is verified:
  ```ts
  if (transactionId !== currentPlaybackTransactionId) {
    console.warn('[useAudioStore] Stale playback transaction superseded:', track.id);
    return;
  }
  ```
- Any older asynchronous resolution that arrives after a newer selection is aborted immediately.

---

## 4. Test Results

- **Manual Track Click in Album**: Track 1 clicked → Track 1 loaded and played. No unexpected skips.
- **Manual Track Click in Search**: Selected track remains active and begins immediate playback.
- **Rapid Track Switching**: 5 fast consecutive track clicks → only the final clicked track remains playing.
- **Natural Completion**: When Track 1 finishes playback naturally, ExoPlayer fires `reason = 1`, and the queue manager advances smoothly to Track 2.
