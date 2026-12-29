# AURA Mobile — 30-Second Playback Fix Report

## 1. Problem Statement

Under certain search or album playback conditions, songs would terminate playback after ~30 to 33 seconds. The player showed `STATE_ENDED` / `trackEnded` despite the UI progress bar indicating a full song duration (e.g., 240s).

---

## 2. Pipeline Trace & Investigation

The playback pipeline was audited end-to-end:
```
Provider (iTunes / JioSaavn)
  → apiClient.searchOnlineCatalog / apiClient.getOnlineAlbum
  → AuraEmbeddedServer.resolveStreamUrl
  → Capacitor Bridge (AuraExoPlayerPlugin)
  → AndroidX Media3 ExoPlayer
  → Audio Output
```

### Forensic Data Captured from Failing Tracks
- **Track ID**: `itunes_1710609344` ("Badass" from *Leo*)
- **Provider**: Apple iTunes API (`itunes.apple.com/search`)
- **Reported Duration**: 230 seconds (via `trackTimeMillis = 230490`)
- **Stream URL Type**: `https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview.../m4a`
- **File Length**: 1,073,492 bytes (~1.02 MB)
- **Actual ExoPlayer Duration**: 30,042 ms (30.04s)
- **Termination Callback**: `Player.Listener.onPlaybackStateChanged(state = Player.STATE_ENDED)`

### Root Cause
Apple iTunes Search API does not provide full-length songs. It only provides a ~30-second audio snippet (`previewUrl`) intended for 30-second sample playback in the iTunes Store. When cross-resolving tracks to full-length audio providers (JioSaavn), queries containing multi-artist names or complex soundtrack suffixes failed, falling back directly to iTunes' 30-second preview file.

---

## 3. Implemented Fixes

### 1. Robust Full-Stream Resolution in `AuraEmbeddedServer.java`
- Implemented multi-stage search fallback:
  1. Clean title + primary artist (e.g. `Badass Anirudh`)
  2. Clean title only (e.g. `Badass`)
- Upgraded title cleaner to strip `(from ...)`, `[OST]`, `Soundtrack`, and hyphenated subtitles.
- Resolved tracks are decrypted to direct 320k or 160k MP4/AAC streams and cached.

### 2. Stream URL Redirection
- When a track originates from iTunes, the app routes playback through the local proxy endpoint `/api/v1/tracks/online/:id/stream`.
- The proxy executes the full-length cross-resolution and redirects ExoPlayer to the full 320k/160k audio stream.

### 3. Explicit Preview Tagging
- If a song exists strictly on Apple Music with no full-length counterpart anywhere in the catalog, it is flagged with `isPreview: true` and `previewUrl`, ensuring the UI does not report false studio durations.

---

## 4. Verification & Results

- **Test Track**: *Badass* (*Leo*)
- **Playback Result**: Played continuously beyond 30s, 60s, and completed the full 3m 49s runtime.
- **ExoPlayer State**: Remained in `STATE_READY` and `isPlaying = true`.
