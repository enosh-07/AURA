# AURA MOBILE — PLAYBACK STATE MACHINE

**Document Reference:** `AURA_PLAYBACK_STATE_MACHINE.md`  
**Classification:** Deterministic Finite State Machine (FSM) & Playback Lifecycle Specification  
**Engine:** AndroidX Media3 ExoPlayer 1.5.1 + Aura Playback Coordinator  
**Compliance Target:** Spotify Audio-Core Playback Architecture  

---

## 1. STATE DEFINITIONS

```
+----------------------------------------------------------------------------------------------------+
|                                    PLAYBACK STATES                                                 |
|                                                                                                    |
|  * IDLE        : Player has no active media item or has been explicitly stopped.                   |
|  * RESOLVING   : Asynchronous stream token acquisition and CDN resolution in flight.               |
|  * LOADING     : MediaItem passed to ExoPlayer; native source preparation initiated.              |
|  * BUFFERING   : Media3 buffering stream bytes (underrun or initial startup < 1500ms).             |
|  * PLAYING     : Audio hardware actively rendering PCM samples; HAL pipeline active.               |
|  * PAUSED      : Audio clock paused; hardware session retained; position preserved.                |
|  * TRANSITION  : Seamless hardware handoff to upcoming lookahead item (Index 1 -> Index 0).         |
|  * ENDED       : Natural conclusion of playback queue (only reachable when Repeat = OFF & Queue End)|
|  * ERROR       : Network drop, decode error, or HTTP 404/403 failure.                              |
+----------------------------------------------------------------------------------------------------+
```

---

## 2. STATE TRANSITION DIAGRAM

```mermaid
stateDiagram-v2
    [*] --> IDLE
    
    IDLE --> RESOLVING : playTrack(track, options)
    
    RESOLVING --> LOADING : Valid TransactionToken & Resolved Stream
    RESOLVING --> ERROR : Token/Resolution Failed
    RESOLVING --> IDLE : Stale Transaction Superseded

    LOADING --> BUFFERING : NativeExoPlayer.load()
    LOADING --> ERROR : Native Load Exception

    BUFFERING --> PLAYING : ExoPlayer STATE_READY & playWhenReady=true
    BUFFERING --> ERROR : Buffering Timeout / Read Error

    PLAYING --> PAUSED : togglePlay() / AudioFocus Loss / Headset Disconnect
    PAUSED --> PLAYING : togglePlay() / AudioFocus Regain
    PAUSED --> RESOLVING : playTrack(newTrack)

    PLAYING --> PLAYING : seekTo(posMs)
    PLAYING --> TRANSITION : Natural Track Completion (Media3 REASON_AUTO)
    
    TRANSITION --> PLAYING : Lookahead MediaItem Becomes Active (Zero Gap)
    TRANSITION --> ENDED : Queue Boundary Reached (Repeat OFF & No Autoplay)

    PLAYING --> ERROR : Stream Decoding Failure / 404

    ERROR --> RESOLVING : Bounded Auto-Recovery (Next Track / Retry)
    ERROR --> IDLE : Max Consecutive Failures Exceeded

    ENDED --> IDLE : Reset / Queue Cleared
    ENDED --> RESOLVING : User Manual Track Selection
```

---

## 3. THE SINGLE PLAYBACK COORDINATOR & TRANSACTION TOKEN ENGINE

### 3.1 The Stale Asynchronous Race Condition Problem
When a user clicks Track A and immediately clicks Track B within 200ms:
1. Two asynchronous network requests are launched in parallel.
2. If Track A's token resolves **after** Track B's token, Track A would overwrite Track B in the player!
3. The UI shows Track B, but audio plays Track A—a critical commercial defect.

### 3.2 The Monotonic Transaction Token Solution
The Single Playback Coordinator enforces strict monotonic tokenization:

```typescript
class PlaybackCoordinator {
  private activeTransactionId = 0n;

  public async requestPlayback(track: Track, options?: PlayTrackOptions): Promise<void> {
    // Generate new monotonically increasing token
    const transactionId = ++this.activeTransactionId;

    // Boundary 1: Local cache verification
    const cachedUrl = await this.resolveLocalCache(track);
    if (this.isStale(transactionId)) return;

    // Boundary 2: Network token resolution
    const streamUrl = cachedUrl || await this.fetchNetworkStream(track);
    if (this.isStale(transactionId)) return;

    // Boundary 3: Native ExoPlayer handoff
    await this.dispatchToNativePlayer(track, streamUrl);
    if (this.isStale(transactionId)) return;

    // Update authoritative React state
    this.commitPlaybackState(track, streamUrl);
  }

  private isStale(token: bigint): boolean {
    return token !== this.activeTransactionId;
  }
}
```

---

## 4. NATIVE MEDIA3 LOOKAHEAD TRANSITIONS

### 4.1 Native Transition Reasons & Filtering
AndroidX Media3 emits `onMediaItemTransition(MediaItem item, int reason)` with four distinct reasons:
- `REASON_AUTO` (`1`): Natural end of current song; ExoPlayer transitioned to lookahead item.
- `REASON_SEEK` (`2`): User seek operation triggered transition.
- `REASON_PLAYLIST_CHANGED` (`3`): Track loaded via `setMediaItem()`.
- `REASON_REPEAT` (`0`): Single-track repeat looped.

**CRITICAL RULE:** AURA strictly verifies `reason === REASON_AUTO` before advancing React queue pointers. Misfiring on `REASON_PLAYLIST_CHANGED` causes track skipping upon user click.

### 4.2 Lookahead Preloading Lifecycle
1. On every track play, AURA identifies the upcoming candidate track from the Queue Manager.
2. The stream URL for the upcoming track is pre-resolved and cached.
3. AURA dispatches `NativeExoPlayer.setNextMediaItem(...)`.
4. ExoPlayer maintains the lookahead media item buffered at Index 1.
5. Transition is seamless, gapless (<5ms), and immune to Android Doze freezing.

---

## 5. HARDWARE SYSTEM EVENTS & AUDIO FOCUS

```mermaid
flowchart TD
    Event["System Audio Event (AuraBackendPlugin)"]
    
    Event -->|"AUDIO_BECOMING_NOISY (Headphones Unplugged)"| PauseImmediately["Pause Playback Immediately"]
    Event -->|"AUDIOFOCUS_LOSS_TRANSIENT (GPS/Phone Call)"| PauseTransient["Pause & Await Regain"]
    Event -->|"AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK (Chime)"| DuckVolume["Duck Volume to 20%"]
    Event -->|"AUDIOFOCUS_LOSS (Other Music App Started)"| Abandon["Pause & Abandon Session"]
    Event -->|"AUDIOFOCUS_GAIN"| ResumePlayback["Restore Volume / Resume Playback"]
```

---

## 6. BOUNDED FAILURE RECOVERY

If an online stream fails during playback (e.g. CDN network timeout or expired signed token):
1. **Retry Phase:** The coordinator retries the active track with a fresh signed token (max 1 retry).
2. **Auto-Skip Phase:** If retry fails, the coordinator records a non-fatal error and automatically advances to the next track in the queue (`advanceNextTrack('error_skip')`).
3. **Circuit Breaker:** If 3 consecutive tracks fail, playback halts, and a user-facing banner ("Network streaming unavailable. Check your connection.") is displayed to prevent infinite spinning.
