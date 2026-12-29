# AURA MOBILE — CRITICAL BUG ROOT CAUSE REPORT

**Date:** October 30, 2026  
**Priority:** P0 — Core Application Reliability  
**Target Hardware:** Realme C67 (`RMX3750` / `RE58B1L1`), Android 14 (API 34)  
**Media Framework:** AndroidX Media3 (ExoPlayer 1.5.1 + MediaSessionService)

---

## EXECUTIVE SUMMARY

During real physical device testing on the Realme C67, three critical P0 failures were identified that prevent AURA from behaving as a reliable, commercial-grade music player:

1. **Bug 1 (Automatic Progression):** The current song completes and playback halts indefinitely instead of advancing to the next queued song.
2. **Bug 2 (Search Breakdown):** The search interface returns 0 songs, 0 artists, and 0 albums for any query, regardless of network availability.
3. **Bug 3 (System Control Disconnect):** Play, pause, next, and previous buttons do not work from Bluetooth headsets or the Android system notification bar.

This report documents the exact root cause, data flow failure stage, code references, and remediation architecture for each bug.

---

## BUG 1: AUTOMATIC NEXT-TRACK PLAYBACK HALTS

### 1. Observed Failure
When a song completes playing, audio stops. The player does not transition to the next song in the playlist context or user queue. When the screen is locked, playback never resumes.

### 2. Full Data Flow Trace
```
Playing Track (ExoPlayer)
  → Natural End (Audio Buffer Drained)
  → Native ExoPlayer fires STATE_ENDED
  → AuraPlaybackService.onPlaybackStateChanged(STATE_ENDED)
  → AuraExoPlayerPlugin.notifyPlaybackState("ENDED") & notifyListeners("trackEnded")
  → Capacitor Bridge (Async IPC to WebView)
  → AudioEngine.ts (NativeExoPlayer 'trackEnded' / 'playbackStateChanged' listener)
  → useAudioStore.ts (audioEngine.onEndedCallback)
  → AudioEventAdapter.ts (handleNativeEnded)
  → queueManager.service.ts (handleNaturalTrackCompletion)
  → advanceNextTrack('natural')
  → playTrackDelegate(nextTrack)
  → useAudioStore.ts (executePlayTrackInternal)
  → NativeExoPlayer.load(...)
  → ExoPlayer.setMediaItem(newTrack) & prepare() & play()
```

### 3. Root Causes Identified

#### Root Cause 1.1: Single-Item Native Playlist & Android Background Doze Throttling
- In [`AuraExoPlayerPlugin.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraExoPlayerPlugin.java) line 152:
  ```java
  player.setMediaItem(mediaItem);
  player.prepare();
  ```
  ExoPlayer's native playlist count is **always exactly 1**. ExoPlayer has zero awareness of upcoming tracks.
- When the song finishes playing, ExoPlayer enters `Player.STATE_ENDED` and **completely stops audio output**.
- In Android 13/14 (especially on Realme UI / ColorOS battery management), **when the screen is off or the app is minimized, the WebView JavaScript thread is immediately throttled or frozen.**
- The Capacitor bridge event `trackEnded` cannot execute JavaScript timers (`setTimeout` in `queueManager.service.ts` line 913 and `AudioEventAdapter.ts` line 209).
- Because ExoPlayer is in `STATE_ENDED` with no next track buffered natively, Android OS assumes playback is complete and tears down CPU wake locks.

#### Root Cause 1.2: Transition Lock Race Condition
- In [`AudioEngine.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/audio/AudioEngine.ts) lines 386 and 408:
  BOTH `playbackStateChanged` (when state is `ENDED`) AND `trackEnded` invoke `this.onEndedCallback?.()` simultaneously.
- In [`AudioEventAdapter.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/audio/AudioEventAdapter.ts) lines 178-183:
  The first call acquires `isTransitionLocked = true`. The second call is immediately dropped with `TRANSITION_CANCELLED: Transition lock active`.
- In [`queueManager.service.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/queueManager.service.ts) line 304:
  `advanceNextTrack` checks `this.isTransitioning`. If an earlier timer or pre-generation was in progress, the entire transition is aborted.

### 4. Remediation Architecture
1. **Pass Upcoming Track Lookahead to Native ExoPlayer:**
   When loading a track in [`AuraExoPlayerPlugin.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraExoPlayerPlugin.java), pass both current track AND the next queued track lookahead (`player.addMediaItem(nextMediaItem)`).
2. **Listen to Native `MEDIA_ITEM_TRANSITION`:**
   In [`AuraPlaybackService.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java), register `onMediaItemTransition(MediaItem mediaItem, int reason)`. When reason is `MEDIA_ITEM_TRANSITION_REASON_AUTO`, ExoPlayer seamlessly transitions at the hardware level with zero gap, zero timer reliance, and without waiting for WebView JavaScript wakeup!
3. **Notify React to Sync Queue Pointer:**
   Native notifies `AuraExoPlayerPlugin` that the track transitioned, allowing `queueManager.service.ts` to advance its pointers asynchronously once the bridge is available.

---

## BUG 2: SEARCH SYSTEM COMPLETELY BROKEN

### 1. Observed Failure
Typing any query (e.g. `"Anirudh"`, `"Arijit Singh"`, `"Taylor Swift"`, `"Shape of You"`) in the Search tab results in an empty dark screen. No songs, artists, or albums ever appear.

### 2. Full Data Flow Trace
```
User Input ("Anirudh")
  → SearchView.tsx (debounced input timer 280ms)
  → apiClient.searchOnlineCatalog("anirudh", language, 30, signal)
  → URL constructed: http://127.0.0.1:4000/api/v1/tracks/online/search?q=anirudh...
  → Fetch request dispatched with apiClient.getHeaders()
  → AuraEmbeddedServer.java receives HTTP GET on loopback port 4000
  → AuraEmbeddedServer.handleClient() checks !isPublicEndpoint(method, rawPath)
  → isPublicEndpoint does NOT match /tracks/online/search
  → AuraEmbeddedServer checks isValidLoopbackToken(authHeader)
  → Auth Header missing or token mismatched
  → AuraEmbeddedServer returns HTTP 401 Unauthorized
  → apiClient.ts receives res.ok == false
  → apiClient.ts silently returns { tracks: [], artists: [], albums: [] }
  → SearchView.tsx receives empty arrays
  → SearchView.tsx has no empty state component, renders blank UI!
```

### 3. Root Causes Identified

#### Root Cause 2.1: Loopback Token Authentication Gate on Public Search Endpoints
- In [`AuraEmbeddedServer.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java) lines 96-108:
  ```java
  public boolean isPublicEndpoint(String method, String path) {
      if ("/api/v1/health".equals(path) || "/health".equals(path)) {
          return true;
      }
      if ("GET".equalsIgnoreCase(method) && (
          (path.startsWith("/api/v1/tracks/online/") && path.endsWith("/stream")) ||
          (path.startsWith("/api/v1/tracks/") && path.endsWith("/stream"))
      )) {
          return true;
      }
      return false;
  }
  ```
  Only `/health` and `/stream` were classified as public!
- All search and discovery endpoints:
  - `/api/v1/tracks/online/search`
  - `/api/v1/tracks/online/trending`
  - `/api/v1/tracks/online/artist/*`
  - `/api/v1/tracks/online/album/*`
  were classified as private endpoints requiring `X-Aura-Loopback-Token`.
- When `useBackendDiagnosticsStore` had not completed its asynchronous native plugin handshake (`NativeBackend.getBackendInfo()`), `loopbackToken` was `null`.
- Requests sent to `http://127.0.0.1:4000` were immediately rejected with:
  `HTTP 401: Authentication required: valid X-Aura-Loopback-Token required`!

#### Root Cause 2.2: Missing Direct Client-Side Fallback in `apiClient.ts`
- In [`apiClient.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/apiClient.ts) lines 1030-1048:
  If the local embedded backend is unreachable, starting up, or returns non-200, `searchOnlineCatalog` has **zero fallback**. It immediately returned `{ tracks: [], artists: [], albums: [] }`.
- Unlike [`lyricsService.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/lyricsService.ts) (which seamlessly falls back to public providers directly when the backend fails), `apiClient.ts` lacked direct client-side querying of JioSaavn and iTunes.

#### Root Cause 2.3: Complete Absence of Empty / Error State in `SearchView.tsx`
- In [`SearchView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/views/SearchView.tsx) lines 298-380:
  When `onlineTracks.length === 0` and `onlineArtists.length === 0`, the view renders nothing. There is no "No tracks found" banner, no retry button, and no guidance to the user.

### 4. Remediation Architecture
1. **Declare Online Search & Discovery Endpoints Public in Embedded Server:**
   In [`AuraEmbeddedServer.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java), permit read-only GET requests for `/tracks/online/search`, `/tracks/online/trending`, `/tracks/online/artist/*`, and `/tracks/online/album/*`.
2. **Implement Resilient Client-Side Provider Fallback in `apiClient.ts`:**
   If the embedded server request fails or returns empty, `searchOnlineCatalog` must directly dispatch queries to JioSaavn's public API (`https://www.jiosaavn.com/api.php?__call=search.getResults...`) and iTunes (`https://itunes.apple.com/search?term=...`) with standard CORS mode.
3. **Add Rich Empty & Error States to `SearchView.tsx`:**
   Display tactile "No results found for '{query}'" with a one-tap retry button and popular search suggestions.

---

## BUG 3: NOTIFICATION AND EARPHONE CONTROLS DO NOT WORK

### 1. Observed Failure
1. Pulling down the Android notification shade shows a notification for AURA, but **it has no media control buttons** (no Previous, no Play/Pause, no Next).
2. Pressing play/pause or double-clicking the button on Bluetooth or wired earphones does nothing or pauses without ability to resume.

### 2. Full Data Flow Trace
```
Earphone Click (Hardware Key Event / Bluetooth AVRCP)
  → Android OS AudioManager receives KEYCODE_MEDIA_PLAY_PAUSE / KEYCODE_MEDIA_NEXT
  → Android OS routes event to active MediaSession
  → Conflict: Two MediaSessions registered!
      Session A: AndroidX Media3 (AuraPlaybackService)
      Session B: @capgo/capacitor-media-session (CapacitorMediaControls)
  → AuraPlaybackService MediaSession checks player.getAvailableCommands()
  → ExoPlayer has only 1 track loaded, so COMMAND_SEEK_TO_NEXT is NOT available
  → MediaSession rejects command as unsupported!
  → Callback onPlayerCommandRequest never executes!
```

### 3. Root Causes Identified

#### Root Cause 3.1: Competing Dual-MediaSession Architecture
- The codebase was concurrently running **two separate media session systems**:
  1. Native AndroidX Media3 `MediaSession` inside [`AuraPlaybackService.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java).
  2. Third-party `@capgo/capacitor-media-session` inside [`mediaControls.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/platform/mediaControls.ts).
- This violates Android's media architecture. When both services register a `MediaSession`, Android routes earphone clicks to the most recently registered session, which did not hold the active ExoPlayer audio hardware instance.

#### Root Cause 3.2: Native Notification Builder Lacked Media Actions
- In [`AuraPlaybackService.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java) lines 82-90:
  ```java
  androidx.core.app.NotificationCompat.Builder builder = new androidx.core.app.NotificationCompat.Builder(this, CHANNEL_ID)
          .setSmallIcon(smallIcon)
          .setContentTitle(currentTitle)
          .setContentText(currentArtist)
          .setContentIntent(pendingIntent)
          .setOngoing(isPlaying)
          .setVisibility(androidx.core.app.NotificationCompat.VISIBILITY_PUBLIC)
          .setPriority(androidx.core.app.NotificationCompat.PRIORITY_LOW);
  ```
  The builder had **ZERO `addAction(...)` calls** and was **NOT configured with `androidx.media.app.NotificationCompat.MediaStyle`**!
- Android cannot display notification action buttons unless `addAction` with explicit `PendingIntent`s are attached to the notification builder!

#### Root Cause 3.3: ExoPlayer Available Commands Rejection on Single Track
- In AndroidX Media3, `MediaSession` verifies `player.getAvailableCommands()`.
- If ExoPlayer's playlist contains only 1 track, `Player.COMMAND_SEEK_TO_NEXT` and `Player.COMMAND_SEEK_TO_PREVIOUS` return `false`!
- The system media notification and Bluetooth headset commands are blocked by Media3 before reaching `MediaSession.Callback.onPlayerCommandRequest`!

### 4. Remediation Architecture
1. **Single Authoritative MediaSession:**
   Eliminate `@capgo/capacitor-media-session` from the active Android media chain. Make AndroidX Media3 `AuraPlaybackService` the **sole authoritative MediaSession and MediaSessionService**.
2. **Explicit Media Notification with MediaStyle & Action PendingIntents:**
   In [`AuraPlaybackService.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java):
   - Add `addAction` for `ic_media_previous` with `ACTION_PREV` PendingIntent.
   - Add `addAction` for `ic_media_play`/`ic_media_pause` with `ACTION_PLAY_PAUSE` PendingIntent.
   - Add `addAction` for `ic_media_next` with `ACTION_NEXT` PendingIntent.
   - Attach `new androidx.media.app.NotificationCompat.MediaStyle().setMediaSession(mediaSession.getSessionCompatToken()).setShowActionsInCompactView(0, 1, 2)`.
3. **Override `onConnect` to Declare Next / Previous Always Available:**
   In `MediaSession.Callback`, override `onConnect` to include `COMMAND_SEEK_TO_NEXT`, `COMMAND_SEEK_TO_PREVIOUS`, and `COMMAND_PLAY_PAUSE` in available player commands regardless of playlist size.
4. **Wire Intent Actions in Service `onStartCommand`:**
   Listen for `ACTION_PLAY_PAUSE`, `ACTION_NEXT`, `ACTION_PREV` and forward them directly to `player.play()`, `player.pause()`, and `AuraExoPlayerPlugin.notifySessionAction(...)`.
