# AURA MOBILE — STREAM RESOLUTION ARCHITECTURE

**Document Reference:** `AURA_STREAM_RESOLUTION_ARCHITECTURE.md`  
**Classification:** Audio Streaming Subsystem Specification  
**Scope:** Stream Token Generation, Multi-Provider Cross-Resolution, Quality Adaptation, Range Requests  
**Target:** AndroidX Media3 ExoPlayer & Embedded Loopback Proxy  

---

## 1. STREAM RESOLUTION PIPELINE OVERVIEW

```mermaid
flowchart TD
    SelectTrack["Track Selection (Canonical Track ID)"] --> CheckSource{"Source Type?"}
    
    CheckSource -->|"Local Device File"| LocalStream["Direct Content URI / File Descriptor"]
    CheckSource -->|"JioSaavn Track"| SaavnDirect["Decrypt DES Token -> 320k / 160k MP4 URL"]
    CheckSource -->|"Apple iTunes Track"| CrossResolve["Cross-Resolution Engine (Clean Title + Artist)"]

    CrossResolve --> QuerySaavn["Query JioSaavn API for Studio Master"]
    
    QuerySaavn -->|Master Found| SaavnDirect
    QuerySaavn -->|Not Found| CheckPreview{"Acceptable as Preview?"}
    
    CheckPreview -->|Yes| ApplePreview["Route 30s Preview & Tag isPreview: true"]
    CheckPreview -->|No| FailResolution["Report Stream Unavailable"]

    SaavnDirect --> MapQuality["Map Requested Quality Tier (LOW / STANDARD / HIGH)"]
    MapQuality --> CacheToken["Cache Token in streamUrlCache (4-Hour TTL)"]
    CacheToken --> IssueRedirect["HTTP 302 Found (Redirect to CDN Edge)"]
    IssueRedirect --> Media3ExoPlayer["AndroidX Media3 ExoPlayer (DefaultHttpDataSource)"]
    Media3ExoPlayer --> AudioHAL["Audio HAL / Output Engine"]
```

---

## 2. THE 30-SECOND PLAYBACK TERMINATION FORENSIC AUDIT

### 2.1 The Mystery of the 30-Second Cutoff
In earlier versions, songs frequently halted after ~30.04 to 31.11 seconds. Forensic packet inspection revealed two interacting root causes:

#### Root Cause A: Apple iTunes Search API Previews
* **Discovery:** The public Apple iTunes Search API (`https://itunes.apple.com/search`) only provides a 30-second AAC `.m4a` audio sample (`previewUrl`), yet its metadata reports the full studio duration in `trackTimeMillis` (e.g., `258,505 ms` / 4m 18s).
* **Failure Mode:** When played natively, ExoPlayer received a valid ~1.0 MB file with ~31 seconds of audio. At 31s, the audio file physically reached EOF. ExoPlayer transitioned to `Player.STATE_ENDED`. The player interpreted this as song completion and stopped.

#### Root Cause B: Media3 Cross-Protocol Redirect Rejection
* **Discovery:** In AndroidX Media3 ExoPlayer, `DefaultHttpDataSource.Factory.setAllowCrossProtocolRedirects()` defaults to `false`.
* **Failure Mode:** When AURA routed audio through the local embedded server (`http://127.0.0.1:4000/api/v1/tracks/online/:id/stream`), the server issued an `HTTP 302 Found` redirect to an external CDN (`https://aac.saavncdn.com/...`). ExoPlayer rejected the cross-protocol redirect (`HTTP -> HTTPS`).
* **Consequence:** The app silently fell back to HTML5 Audio in the WebView. On Android 14, background battery optimizations freeze WebView network threads after ~30 seconds of screen lock, killing playback.

---

## 3. ENGINEERING SOLUTIONS IMPLEMENTED

### 3.1 Cross-Resolution Engine & Metadata Sanitization
When an iTunes track is selected, AURA never assigns the raw `previewUrl` for primary playback. It cross-resolves against full-length CDNs using sanitization heuristics:

```java
public String cleanTrackTitle(String title) {
    if (title == null) return "";
    return title
        .replaceAll("(?i)\\s*[\\[\\(](from|feat|ft|official|lyric|audio|video|remaster|soundtrack).*?[\\]\\)]", "")
        .replaceAll("(?i)[—–-]\\s*(from|remix|official|soundtrack).*", "")
        .replaceAll("[^\\p{L}\\p{Nd}\\s]", " ")
        .replaceAll("\\s+", " ")
        .trim();
}

public String extractPrimaryArtist(String artist) {
    if (artist == null) return "";
    return artist.split("[,/;&]|(?i)feat\\.|(?i)ft\\.")[0].trim();
}
```

### 3.2 Cross-Protocol Redirect Support in Media3
In [`AuraPlaybackService.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java):
```java
DefaultHttpDataSource.Factory httpDataSourceFactory = new DefaultHttpDataSource.Factory()
        .setUserAgent("AURA-Music/1.0.1 (Linux; Android 14; ExoPlayer 1.5.1)")
        .setAllowCrossProtocolRedirects(true)
        .setConnectTimeoutMs(15000)
        .setReadTimeoutMs(20000);
```

### 3.3 HTTP 206 Byte-Range Request Management
Full-length streaming requires robust support for HTTP Range requests so ExoPlayer can buffer non-sequentially, seek instantaneously, and verify total content length:

```http
GET /492/song_320.mp4 HTTP/1.1
Host: aac.saavncdn.com
Range: bytes=1300000-1304095

HTTP/1.1 206 Partial Content
Content-Type: audio/mp4
Content-Length: 4096
Content-Range: bytes 1300000-1304095/8121990
Accept-Ranges: bytes
```

ExoPlayer verifies `Content-Range` against total file size (`8.12 MB` = ~3m 23s at 320kbps), guaranteeing full-length continuous streaming.

---

## 4. PROVIDER CAPABILITY MAPPING

| Provider | Supported Codecs | Quality Tiers Available | Max Bitrate | Container | Notes |
|---|---|---|---|---|---|
| **JioSaavn** | AAC | `LOW` (96k), `STANDARD` (160k), `HIGH` (320k) | 320 kbps | MP4 / M4A | Direct CDN delivery; DES-decrypted token. |
| **Apple Music / iTunes** | AAC | `PREVIEW_ONLY` (256k sample) | 256 kbps | M4A | 30s preview; cross-resolves to JioSaavn master. |
| **Local Storage** | FLAC, ALAC, WAV, MP3, OPUS, AAC | `LOSSLESS`, `HI_RES_LOSSLESS`, `HIGH` | >1411 kbps | Native / FileDescriptor | Bit-perfect PCM delivery directly to Audio HAL. |

---

## 5. STREAM CACHING & EXPIRATION SPECIFICATION

- **Cache Store:** In-memory `ConcurrentHashMap<String, StreamCacheEntry>` in Java + IndexedDB token map in React.
- **Cache Key:** `${trackId}_${qualityTier}`.
- **Time-to-Live (TTL):** 4 Hours (14,400,000 ms).
- **Eviction Policy:** Least Recently Used (LRU) with a maximum capacity of 300 active stream tokens.
- **Automatic Invalidation:** Stream tokens are automatically purged upon receiving an `HTTP 403 Forbidden` or `HTTP 410 Gone` error, triggering an immediate re-resolution.
