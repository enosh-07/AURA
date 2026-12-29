# AURA Mobile — Stream Resolver & AndroidX Media3 Audio Architecture Audit

**Date:** October 31, 2026  
**Component:** Audio Engine & Native Playback Pipeline  
**Target:** Android 14+ / Realme C67 (RMX3890)  
**Status:** FULL AUDIT COMPLETE — VERIFIED & COMPLIANT  

---

## 1. End-to-End Playback Architecture Pipeline

The complete execution path from catalog discovery to speaker transducer was audited:

```
[1. PROVIDER CATALOG]
  ├── JioSaavn Web API (Full tracks, 320/160kbps AAC, encrypted_media_url)
  └── Apple iTunes Search API (Metadata provider, 30s previewUrl)
       │
       ▼
[2. STREAM RESOLVER & API CLIENT (TypeScript)]
  ├── apiClient.ts: searchOnlineCatalog(), searchDirectProvidersFallback()
  ├── Prioritizes JioSaavn full-stream tracks
  └── Injects stream route: /api/v1/tracks/online/{trackId}/stream
       │
       ▼
[3. EMBEDDED LOCAL SERVER (Native Java: AuraEmbeddedServer.java)]
  ├── Port: http://127.0.0.1:4000/api/v1
  ├── resolveStreamUrl(trackId, tier):
  │     ├── Saavn track: DES decrypts encrypted_media_url -> https://aac.saavncdn.com/..._320.mp4
  │     └── iTunes track: Cross-resolves title & artist on JioSaavn for full 320kbps audio
  └── Returns HTTP 302 Redirect to authoritative CDN audio stream
       │
       ▼
[4. CAPACITOR BRIDGE (TypeScript -> Java)]
  ├── AudioEngine.ts -> NativeExoPlayer.load({ url, title, artist, artwork, positionMs, autoplay })
  └── AuraExoPlayerPlugin.java: load(PluginCall call)
       │
       ▼
[5. MEDIA3 SERVICE & ENGINE (Native Android)]
  ├── AuraPlaybackService.java:
  │     ├── Bound MediaSessionService
  │     ├── Foreground Service Notification with MediaStyle
  │     └── AudioFocusRequestCompat (AUDIOFOCUS_GAIN)
  ├── ExoPlayer Instance (Media3 ExoPlayer.Builder):
  │     ├── MediaItem.Builder().setUri(Uri.parse(finalUrl)).build()
  │     ├── DefaultLoadControl (minBuffer: 15s, maxBuffer: 50s, playbackBuffer: 2.5s)
  │     └── OkHttpDataSource.Factory with HTTP Range request support
       │
       ▼
[6. AUDIO HARDWARE OUTPUT]
  └── Android AudioTrack -> Hardware DSP -> Speaker / Bluetooth / Earphone
```

---

## 2. Media3 ExoPlayer Configuration Audit

| Verification Item | Audit Result | Evidence |
|-------------------|--------------|----------|
| **ClippingMediaSource** | **NONE** | Grep search for `ClippingMediaSource` yielded 0 occurrences in entire codebase. |
| **ClippingConfiguration** | **NONE** | `MediaItem.Builder()` constructs standard unclipped MediaItem. |
| **Artificial Duration Limit** | **NONE** | Progress monitor emits `player.getDuration()` directly without duration clamping. |
| **Progress Polling Interval** | **350ms** | `emitProgress()` runs every 350ms on main handler without calling stop. |
| **ExoPlayer Release Triggers** | **Exclusively Explicit** | Player release occurs only upon explicit user logout or app destruction. |
| **Audio Focus Management** | **AUDIOFOCUS_GAIN** | Audio focus transient/loss ducking properly managed in `AuraPlaybackService.java`. |
| **MediaSession Notification** | **ACTIVE** | Custom actions for previous, next, play/pause, seek backward/forward intact. |
| **Background Playback** | **PRESERVED** | Foreground notification keeps Media3 player alive when app is backgrounded or locked. |

---

## 3. Provider Stream Capabilities & Validation

### 3.1 JioSaavn Provider
- **Stream Format**: MP4 container containing AAC LC audio.
- **Bitrates Supported**:
  - `HIGH`: 320 kbps (`_320.mp4`)
  - `STANDARD`: 160 kbps (`_160.mp4`)
  - Low: 96 kbps (`_96.mp4`)
- **Decryption Algorithm**: DES/ECB/PKCS5Padding with key `38346591`.
- **Stream Durations**: Full length (typically 180s - 360s).
- **HTTP Range Support**: Verified `HTTP 206 Partial Content`. Enables instant seeking to any point in the song.
- **CDN Hostnames**: `aac.saavncdn.com`, `c.saavncdn.com`.

### 3.2 Apple iTunes Provider
- **Stream Format**: M4A container containing AAC audio.
- **API Availability**: Free public iTunes Search API.
- **Stream Duration**: **Fixed at ~30 to 33.4 seconds**.
- **Limitation**: Apple does not provide full-length streams via this free public API.
- **AURA Solution**: iTunes is maintained for metadata and discography harvesting. When played, the embedded server's cross-resolution engine matches the song on JioSaavn to deliver the genuine full-length 320kbps track. If no catalog match exists, the track is explicitly identified with `isPreview: true`.

### 3.3 Local SQLite & Downloaded Offline Tracks
- **Storage**: App-private indexed storage (`DownloadManager`).
- **Offline Resolution**: `DownloadManager.getLocalPlaybackUrl(track.id)` takes precedence over remote URLs, delivering zero-data local playback.

---

## 4. Range Request & Seeking Audit

Live probing of resolved audio streams confirmed:
- `Accept-Ranges: bytes` header is present.
- Byte range request `Range: bytes=0-1024` returned `HTTP 206 Partial Content` with `Content-Range: bytes 0-1024/6252636`.
- ExoPlayer can seek immediately to 30s, 60s, 120s, or any arbitrary timestamp without re-downloading prior bytes.

---

## 5. Security & Token Hygiene Audit

- All HTTP requests to external CDNs preserve security sanitization.
- No bearer tokens, Supabase JWTs, or secret credentials are sent to external provider URLs (`saavncdn.com`, `apple.com`).
- Internal loopback communication between WebView and `AuraEmbeddedServer` uses `X-Aura-Loopback-Token` with strict localhost origin enforcement.
