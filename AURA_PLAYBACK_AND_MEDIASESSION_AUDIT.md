# AURA — Media3 / ExoPlayer & MediaSession Architecture Audit

**Status**: Comprehensive Technical Audit  
**Target Platform**: Android 14 (API 34) / Realme C67 (`RMX3750` / `RE58B1L1`)  
**Component Scope**: Native Android Audio Pipeline, MediaSession, Foreground Service, Earphone & Notification Controls

---

## 1. Executive Summary

A deep architectural inspection was conducted across the native Java Android layer ([`AuraPlaybackService.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java), [`AuraExoPlayerPlugin.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraExoPlayerPlugin.java)), the Capacitor bridge layer ([`nativeExoPlayer.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/platform/nativeExoPlayer.ts), [`mediaControls.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/platform/mediaControls.ts)), and the React state/queue management layer ([`AudioEngine.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/audio/AudioEngine.ts), [`queueManager.service.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/queueManager.service.ts)).

The audit established two core architectural flaws responsible for playback stopping after the current track and earphone/notification control failures:
1. **Queue Isolation & Lack of Native Lookahead**: The queue exclusively resides in the JavaScript layer (`queueManager.service.ts`). Native ExoPlayer is loaded with exactly one `MediaItem` at a time via `player.setMediaItem(mediaItem)`. Native lookahead is zero. When the track finishes, ExoPlayer enters `STATE_ENDED`. In Android 14 Doze mode (screen off / background), the WebView's JavaScript timers and async event loops are throttled, preventing JavaScript from instructing ExoPlayer to play the next track.
2. **Dual Competing MediaSessions & Defective Notification**: The application instantiated **two competing `MediaSession` objects**:
   - Native AndroidX Media3 `MediaSession` created in [`AuraPlaybackService.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java).
   - `@capgo/capacitor-media-session` (MediaSessionCompat) instantiated in [`mediaControls.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/platform/mediaControls.ts).  
   Additionally, `AuraPlaybackService.updateForegroundNotification()` built a `NotificationCompat` with zero `Action`s and no `MediaStyle`, rendering a static card without playback buttons. Furthermore, because ExoPlayer only held 1 item, `player.getAvailableCommands()` excluded `COMMAND_SEEK_TO_NEXT`, causing Media3 to discard earphone skip signals before reaching the callback.

---

## 2. Playback Engine & Native Architecture

### 2.1 ExoPlayer Lifecycle & Configuration

In [`AuraPlaybackService.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java), the native player is constructed with:
- **Audio Attributes**: `C.AUDIO_CONTENT_TYPE_MUSIC`, `C.USAGE_MEDIA` with `handleAudioFocus = true`.
- **Becoming Noisy**: `setHandleAudioBecomingNoisy(true)` pauses playback automatically when wired or Bluetooth headphones disconnect.
- **Load Control**: `DefaultLoadControl` configured for high-fidelity streaming:
  - Minimum buffer: 15,000 ms
  - Maximum buffer: 60,000 ms
  - Playback start buffer: 1,500 ms
  - Rebuffer start buffer: 3,000 ms
- **Wake Lock**: `C.WAKE_MODE_NETWORK` to keep WiFi/cellular radios awake during background streaming.

```
┌─────────────────────────────────────────────────────────────┐
│                     Android System                          │
│   (Lock Screen, System Notification Bar, Bluetooth / Wired) │
└──────────────────────────────┬──────────────────────────────┘
                               │
            Media Button Events & Controller IPC
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│              AuraPlaybackService (MediaSession)              │
│  - MediaSession.Callback (onConnect, onPlayerCommandRequest)│
│  - Single authoritative AndroidX Media3 MediaSession         │
│  - Foreground Service (FOREGROUND_SERVICE_TYPE_MEDIA)       │
└──────────────────────────────┬──────────────────────────────┘
                               │
                       ExoPlayer Commands
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                 AndroidX Media3 ExoPlayer                   │
│  - Playlist: [Current Track (Item 0), Next Track (Item 1)]   │
│  - Native Seamless Transition on Track End                  │
│  - Audio Session ID -> AuraAudioEffectsManager (EQ/Bass)     │
└──────────────────────────────┬──────────────────────────────┘
                               │
                         Bridge Events
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                    AuraExoPlayerPlugin                      │
│     (Capacitor Plugin: events, loadQueue, setNextItem)      │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                      AURA Web / React                       │
│     (AudioEngine.ts, AudioEventAdapter.ts, queueManager)     │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. Analysis of Critical Deficiencies

### 3.1 Defect 1: Single MediaItem Queueing & Background Doze Starvation

#### Root Cause Analysis
In [`AuraExoPlayerPlugin.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraExoPlayerPlugin.java) line 152:
```java
player.setMediaItem(mediaItem);
player.prepare();
```
Only one `MediaItem` is ever passed to ExoPlayer.
When the track concludes:
1. Native ExoPlayer transitions to `Player.STATE_ENDED`.
2. Native player fires `onPlaybackStateChanged(STATE_ENDED)`.
3. `AuraExoPlayerPlugin.notifyPlaybackState` sends a Capacitor event `trackEnded` to the WebView.
4. When the user's screen is locked or the app is minimized, Android's Doze mode and App Standby throttle the WebView process. JavaScript timers (`setTimeout`) and Promises are suspended or delayed by seconds to minutes.
5. In [`queueManager.service.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/queueManager.service.ts) line 913, `setTimeout(..., 50)` never fires or is severely deferred.
6. Result: Playback stops completely at the end of the song.

#### Architectural Remedy
ExoPlayer natively supports playlist lookahead and gapless playback:
1. `AuraExoPlayerPlugin` must expose `setNextMediaItem(call)` or pre-populate the queue with the upcoming track (`player.addMediaItem(nextMediaItem)`).
2. When the current track reaches completion, ExoPlayer automatically transitions to Item 1 in native code with zero millisecond latency, without waiting for JavaScript.
3. ExoPlayer's `Player.Listener.onMediaItemTransition(MediaItem mediaItem, int reason)` fires immediately.
4. The native service emits a transition event `mediaItemTransition` back to React with the new track index/URI, keeping React's queue state in perfect synchronization.
5. When the user selects repeat-one, `player.setRepeatMode(Player.REPEAT_MODE_ONE)` is applied natively.

---

### 3.2 Defect 2: Dual MediaSession Conflict

#### Root Cause Analysis
In [`mediaControls.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/platform/mediaControls.ts):
```typescript
import { MediaSession } from '@capgo/capacitor-media-session';
...
await MediaSession.setActionHandler({ action: 'play' }, ...);
await MediaSession.setMetadata(...);
```
`@capgo/capacitor-media-session` creates a separate Android `android.support.v4.media.session.MediaSessionCompat`.
Meanwhile, [`AuraPlaybackService.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java) creates an `androidx.media3.session.MediaSession`.

On Android 14, having two active media sessions in the same application package causes:
- The system media router and Bluetooth AVRCP daemon to oscillate between the two sessions.
- Inconsistent audio metadata display on car head units and smartwatches.
- Race conditions where pausing from earphones pauses the dormant session while ExoPlayer continues playing, or vice versa.

#### Architectural Remedy
- **Single Source of Truth**: On Android native runtime (`Capacitor.getPlatform() === 'android'`), `@capgo/capacitor-media-session` must be suppressed.
- `AuraPlaybackService` is the **only** MediaSession provider on Android.
- Web Media Session API remains enabled for browser/PWA runtimes.

---

### 3.3 Defect 3: Missing Notification Actions & MediaStyle

#### Root Cause Analysis
In [`AuraPlaybackService.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java) lines 82-90:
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
- No actions (`.addAction()`) are added.
- No `androidx.media.app.NotificationCompat.MediaStyle` is attached.
- As a consequence, Android displays a plain system notification without Prev, Play/Pause, or Next buttons.

#### Architectural Remedy
1. Register `PendingIntent` actions for:
   - `ACTION_PREVIOUS` (`com.aura.app.ACTION_PREV`)
   - `ACTION_PLAY_PAUSE` (`com.aura.app.ACTION_PLAY_PAUSE`)
   - `ACTION_NEXT` (`com.aura.app.ACTION_NEXT`)
2. Attach `androidx.media.app.NotificationCompat.MediaStyle`:
   - Set `setShowActionsInCompactView(0, 1, 2)`.
   - Set `setMediaSession(mediaSession.getSessionCompatToken())` or connect Media3 token.
3. Handle intents in `AuraPlaybackService.onStartCommand(Intent intent, int flags, int startId)`:
   - When `ACTION_PLAY_PAUSE` arrives: toggle `player.isPlaying()`.
   - When `ACTION_PREV` arrives: notify `AuraExoPlayerPlugin.notifySessionAction("prev")` or execute native seek.
   - When `ACTION_NEXT` arrives: notify `AuraExoPlayerPlugin.notifySessionAction("next")` or transition to next item.

---

### 3.4 Defect 4: Media3 Command Filtering on Earphones

#### Root Cause Analysis
In [`AuraPlaybackService.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java) line 153:
```java
MediaSession.Callback callback = new MediaSession.Callback() {
    @Override
    public int onPlayerCommandRequest(MediaSession session, MediaSession.ControllerInfo controller, int playerCommand) {
        if (playerCommand == Player.COMMAND_SEEK_TO_NEXT) {
            AuraExoPlayerPlugin.notifySessionAction("next");
            return SessionResult.RESULT_SUCCESS;
        } ...
    }
};
```
AndroidX Media3 performs security and capability checks **before** `onPlayerCommandRequest` is invoked:
- It checks `player.isCommandAvailable(playerCommand)`.
- When ExoPlayer has only 1 track loaded, `player.isCommandAvailable(Player.COMMAND_SEEK_TO_NEXT)` returns `false`.
- Media3's internal `MediaSessionImpl` immediately returns `SessionResult.RESULT_ERROR_NOT_SUPPORTED` and drops the earphone double-click or media button!

#### Architectural Remedy
Override `onConnect` in `MediaSession.Callback`:
```java
@Override
public MediaSession.ConnectionResult onConnect(MediaSession session, MediaSession.ControllerInfo controller) {
    MediaSession.ConnectionResult defaultResult = MediaSession.Callback.super.onConnect(session, controller);
    Player.Commands customCommands = defaultResult.availablePlayerCommands.buildUpon()
            .add(Player.COMMAND_SEEK_TO_NEXT)
            .add(Player.COMMAND_SEEK_TO_PREVIOUS)
            .add(Player.COMMAND_PLAY_PAUSE)
            .build();
    return MediaSession.ConnectionResult.accept(defaultResult.availableSessionCommands, customCommands);
}
```
This guarantees that earphone media button events and external Bluetooth controllers are always accepted and routed to our handlers.

---

## 4. Bridge Synchronization Specification

### 4.1 Native -> React Event Matrix

| Native Event | Trigger Condition | React Listener in AudioEngine | Action Taken |
| :--- | :--- | :--- | :--- |
| `mediaSessionAction` | Earphone or notification button clicked (`"next"`, `"prev"`, `"play"`, `"pause"`) | `NativeExoPlayer.addListener('mediaSessionAction')` | Dispatches to `queueManager.advanceNextTrack()` or `togglePlay()` |
| `mediaItemTransition` | ExoPlayer automatically advances to next preloaded item | `NativeExoPlayer.addListener('mediaItemTransition')` | Updates `useAudioStore.currentTrack`, syncs queue index |
| `trackEnded` | Current media item completed | `NativeExoPlayer.addListener('trackEnded')` | Verifies queue progression fallback |
| `playbackStateChanged` | ExoPlayer state: `STATE_BUFFERING`, `STATE_READY`, `STATE_ENDED` | `NativeExoPlayer.addListener('playbackStateChanged')` | Updates UI buffering spinners and indicators |
| `isPlayingChanged` | Audio output started / paused | `NativeExoPlayer.addListener('isPlayingChanged')` | Syncs play/pause icon states |
| `audioFormatChanged` | Track container parsed (codec, bitrate, sample rate) | `NativeExoPlayer.addListener('audioFormatChanged')` | Feeds Audio Lab & Quality Badge |
| `playbackError` | Stream 404, TLS handshake error, decoding error | `NativeExoPlayer.addListener('playbackError')` | Triggers resilient stream recovery & auto-skip |

---

## 5. Implementation Roadmap for Part D & Part B

1. **Phase 1**: Clean up dual-session in [`mediaControls.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/platform/mediaControls.ts) so Android native uses Media3 exclusively.
2. **Phase 2**: Add notification actions (`ACTION_PREV`, `ACTION_PLAY_PAUSE`, `ACTION_NEXT`), `MediaStyle`, and pending intents in [`AuraPlaybackService.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java).
3. **Phase 3**: Override `onConnect` in [`AuraPlaybackService.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java) to explicitly advertise `COMMAND_SEEK_TO_NEXT` and `COMMAND_SEEK_TO_PREVIOUS`.
4. **Phase 4**: Add `setNextMediaItem` / queue lookahead in [`AuraExoPlayerPlugin.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraExoPlayerPlugin.java) and listen to `onMediaItemTransition`.
5. **Phase 5**: Hook `queueManager.service.ts` to push the upcoming track lookahead to `NativeExoPlayer` on every track selection.
