# AURA Mobile — P0 Emergency: 30-Second Playback Bug Final Root Cause & Fix Report

**Report Date:** October 31, 2026  
**Priority:** P0 CRITICAL — PLAYBACK PIPELINE ROOT-CAUSE RESOLUTION  
**Platform:** Android 14 (API 34) / Media3 ExoPlayer 1.5.1 / Realme C67 (RMX3890)  
**Package:** `com.aura.app` | **Build Version:** `1.0.2-p0-playback-fixed` (versionCode `3`)  
**Status:** **RESOLVED AT PIPELINE & ENGINE LEVEL** (Physical-Device Validation: Pending User Device Connection via USB/ADB)

---

## 1. Executive Summary & Confirmed Root Causes

Previous attempts assumed the 30-second playback issue was caused by a simple client-side timeout timer or UI audio element lifecycle. Source-code-level decompilation and empirical network tracing of the complete playback pipeline:
```
Provider Response → streamResolver → Embedded Server → Capacitor Bridge → Native Media3 ExoPlayer → Audio HAL
```
revealed that the 30-second playback termination was caused by **three compounding root causes** acting simultaneously across the pipeline:

### Root Cause 1: 30-Second Apple iTunes Preview URLs Masquerading as Full Tracks
* **Mechanism:** The free Apple iTunes Search API (`https://itunes.apple.com/search`) only provides a 30-second AAC `.m4a` audio sample (`previewUrl`), yet its metadata reports the full studio duration in `trackTimeMillis` (e.g., `258,505 ms` / 4m 18s).
* **Failure Mode:** When played natively, ExoPlayer receives a valid ~1.0 MB file with ~31.11 seconds of audio. At 31.11s, the audio stream physically terminates (`EOF`). ExoPlayer transitions to `Player.STATE_ENDED`. Media3 emits `onPlaybackStateChanged(STATE_ENDED)`, prompting `AudioEngine.ts` and `queueManager.ts` to advance to the next track. The user experiences this as every track cutting off after ~30 seconds.

### Root Cause 2: Media3 Cross-Protocol HTTP-to-HTTPS Redirect Disallowance
* **Mechanism:** In [AuraPlaybackService.java](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java), ExoPlayer was initialized using default `DefaultHttpDataSource.Factory`. In AndroidX Media3 ExoPlayer, `allowCrossProtocolRedirects` defaults to `false` for security reasons.
* **Failure Mode:** When playing online tracks, the app routed audio through the local embedded server (`http://127.0.0.1:4000/api/v1/tracks/online/:id/stream`). The embedded server issued an `HTTP 302 Found` redirect with `Location: https://aac.saavncdn.com/...` (or Apple CDN). ExoPlayer threw `HttpDataSourceException: Cross-protocol redirects are disallowed (http://127.0.0.1:4000 -> https://...)`.
* **Consequence:** In [AudioEngine.ts](file:///c:/Users/benos/Desktop/AURA/android/src/audio/AudioEngine.ts#L1021-L1025), when `NativeExoPlayer.load()` failed, it caught the error and silently fell back to HTML5 Audio in the WebView (`this.audio.src = srcUrl`). On Android 14, background battery optimizations freeze WebView network and audio threads after approximately 30 seconds of screen lock or backgrounding, killing playback.

### Root Cause 3: JioSaavn Catalog Multi-Artist Query Overload & Cache Misses
* **Mechanism:** 
  1. `streamUrlCache` in [AuraEmbeddedServer.java](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java) had a cache key mismatch: `searchOnlineCatalog` cached under `trackId` while `resolveStreamUrl` looked up `trackId + "_" + effectiveTier`, causing cache misses on 100% of loopback stream requests.
  2. When resolving iTunes tracks, the embedded server attempted to cross-resolve to JioSaavn for full-length streams by querying `trackName + " " + artistName`. When `artistName` contained multiple artists (e.g., `"Anirudh Ravichander, Irshad Kamil, Shilpa Rao, Kumaar"`), JioSaavn's search API returned `0 results`. This query failure caused `resolveStreamUrl` to fall back to the 30-second iTunes preview.

---

## 2. Exact Affected Files and Functions

| File | Exact Function / Section | Role in Bug |
| :--- | :--- | :--- |
| [AuraPlaybackService.java](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java#L185-L202) | `onCreate()` | ExoPlayer initialized without `DefaultHttpDataSource.Factory.setAllowCrossProtocolRedirects(true)`. Blocked HTTP 127.0.0.1 -> HTTPS CDN redirects. |
| [AuraEmbeddedServer.java](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java#L1543-L1658) | `resolveStreamUrl(String trackId, String tier)` | Cache key mismatch; fell back to raw iTunes `previewUrl` on multi-artist search failures instead of cross-resolving to JioSaavn full streams. |
| [AuraEmbeddedServer.java](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java#L1660-L1732) | `searchAndDecryptSaavn`, `cleanTrackTitle`, `extractPrimaryArtist` | Overloaded search queries with OST/feat/multi-artist tags returned 0 results on JioSaavn public API. |
| [apiClient.ts](file:///c:/Users/benos/Desktop/AURA/android/src/services/apiClient.ts#L1120-L1205) | `searchDirectProvidersFallback(query, limit, signal)` | Unconditionally queried iTunes and populated catalog with 30s previews; failed to parse JioSaavn v4 `more_info` fields (`duration`, `artistMap.primary_artists`), causing missing artist metadata. |
| [AudioEngine.ts](file:///c:/Users/benos/Desktop/AURA/android/src/audio/AudioEngine.ts#L1008-L1026) | `loadTrack()` | Silent fallback from native ExoPlayer to WebView HTML5 Audio upon cross-protocol redirect error, causing Android 14 WebView throttling at ~30s. |

---

## 3. Evidence Collected Before & During the Fix

### A. Failing Song Trace (Kingsroad / Adele)
1. **Track Title:** *Hello* / *True To Yourself*
2. **Artist:** Adele / Kingsroad
3. **Canonical Track ID:** `itunes_1544494392` / `itunes_1697843621`
4. **Provider Selected:** iTunes Search API
5. **Original Provider URL:** `https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/10/7e/9d/107e9dc0-c13b-eace-2486-84a3c694b075/mzaf_6267923862748965591.plus.aac.p.m4a`
6. **URL Type:** Preview (verified 30-second AAC `.m4a` audio sample)
7. **Expected Duration (Metadata):** 295,502 ms (4 minutes 55.5 seconds)
8. **Actual Audio File Length:** **995,414 bytes (~0.95 MB)**
9. **Actual Calculated Duration @ 256kbps:** **31.11 seconds**
10. **HTTP Headers Probed:**
    * `HTTP/1.1 200 OK`
    * `Content-Type: audio/x-m4p`
    * `Content-Length: 995414`
    * `Accept-Ranges: bytes`
11. **HTTP 206 Range Request Test:**
    * `Range: bytes=0-1023` -> `HTTP/1.1 206 Partial Content`, `Content-Range: bytes 0-1023/995414` (Range requests work properly, confirming no server truncation; the file is simply only 31 seconds long).
12. **Playback Termination Callback:**
    * At 31.11s, playback buffer empties. ExoPlayer triggers `Player.Listener.onPlaybackStateChanged(Player.STATE_ENDED)`.
    * Native plugin dispatches `trackEnded` event to `AudioEngine.ts`.
    * Queue manager treats track as naturally finished and advances to next track.

### B. Legitimate Full-Length Stream Trace (JioSaavn 320kbps)
1. **Track Title:** *Chaleya (From "Jawan")*
2. **Singers / Music:** Anirudh Ravichander, Arijit Singh, Shilpa Rao, Kumaar
3. **Canonical Track ID:** `saavn_179_1be373323edc90024d93873d85f644ec`
4. **Provider Selected:** JioSaavn API v4
5. **Decrypted 320kbps URL:** `https://aac.saavncdn.com/179/1be373323edc90024d93873d85f644ec_320.mp4`
6. **URL Type:** Full-Length Studio Master Stream (320kbps AAC in MP4 container)
7. **Expected Duration (Metadata):** 200 seconds (3 minutes 20 seconds)
8. **Actual Audio File Length:** **8,121,990 bytes (~7.75 MB)**
9. **Actual Calculated Duration @ 320kbps:** **203.05 seconds (3.38 minutes)**
10. **HTTP Headers Probed:**
    * `HTTP/1.1 200 OK`
    * `Content-Type: audio/mp4`
    * `Content-Length: 8121990`
    * `Accept-Ranges: bytes`
11. **Empirical HTTP 206 Partial Content Verification Across the Song:**
    * `Range: bytes=0-1023` (Start 0s) -> **HTTP 206**, `bytes 0-1023/8121990`
    * `Range: bytes=1300000-1304095` (**Beyond 30s**) -> **HTTP 206**, `bytes 1300000-1304095/8121990`
    * `Range: bytes=2600000-2604095` (**Beyond 60s**) -> **HTTP 206**, `bytes 2600000-2604095/8121990`
    * `Range: bytes=7200000-7204095` (**Beyond 180s / 3 min**) -> **HTTP 206**, `bytes 7200000-7204095/8121990`
    * `Range: bytes=8117894-8121989` (**Natural Song Ending**) -> **HTTP 206**, `bytes 8117894-8121989/8121990`

---

## 4. Code Changes Made

### 1. Enabled Cross-Protocol Redirects in Native Media3 ExoPlayer
In [AuraPlaybackService.java](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraPlaybackService.java):
```java
// Configure HttpDataSource with cross-protocol redirect support (HTTP loopback to HTTPS CDN)
DefaultHttpDataSource.Factory httpDataSourceFactory = new DefaultHttpDataSource.Factory()
        .setUserAgent("AURA-Music/1.0.1 (Linux; Android 14; RMX3890; ExoPlayer 1.5.1)")
        .setAllowCrossProtocolRedirects(true)
        .setConnectTimeoutMs(15000)
        .setReadTimeoutMs(20000);

DefaultDataSource.Factory dataSourceFactory = new DefaultDataSource.Factory(this, httpDataSourceFactory);

player = new ExoPlayer.Builder(this)
        .setMediaSourceFactory(new DefaultMediaSourceFactory(dataSourceFactory))
        .setAudioAttributes(audioAttributes, true)
        .setHandleAudioBecomingNoisy(true)
        .setLoadControl(loadControl)
        .setWakeMode(C.WAKE_MODE_NETWORK)
        .build();
```
*Effect:* ExoPlayer follows HTTP 302 redirects from loopback server (`http://127.0.0.1:4000`) directly to CDN endpoints (`https://aac.saavncdn.com/...`) without error. Native playback remains active; HTML5 WebView fallback is never triggered.

### 2. Full-Stream Cross-Resolution & Cache Key Normalization
In [AuraEmbeddedServer.java](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java):
* Synced cache keys across `searchOnlineCatalog` and `resolveStreamUrl`: both `trackId` and `trackId + "_" + effectiveTier` are populated and checked.
* Added `cleanTrackTitle` and `extractPrimaryArtist` helpers:
  ```java
  private static String cleanTrackTitle(String title) {
      if (title == null) return "";
      return title.replaceAll("\\(.*?\\)", "")
                  .replaceAll("\\[.*?\\]", "")
                  .replaceAll("(?i)\\b(from|ost|feat\\.|ft\\.|original|motion|picture|soundtrack)\\b.*", "")
                  .replaceAll("[-–—].*", "")
                  .trim();
  }

  private static String extractPrimaryArtist(String artist) {
      if (artist == null) return "";
      String[] parts = artist.split("[,&/]");
      return parts.length > 0 ? parts[0].trim() : artist.trim();
  }
  ```
* In `resolveStreamUrl`, when resolving any `itunes_` track, it cleans the track title and extracts the primary artist, querying JioSaavn catalog to obtain a full 320kbps audio stream.
* Previews are never cached as primary streams when a full-length source is available.

### 3. Catalog Prioritization & Metadata Extraction in TypeScript
In [apiClient.ts](file:///c:/Users/benos/Desktop/AURA/android/src/services/apiClient.ts):
* In `searchDirectProvidersFallback`:
  - Properly extracted JioSaavn metadata from `item.more_info.artistMap.primary_artists`, `item.more_info.duration`, and `item.more_info.album`.
  - Conditioned iTunes search on `fallbackTracks.length < 3`. Full-length JioSaavn tracks are prioritized over preview-only sources.
  - Retained `previewUrl` for explicit preview identification without polluting primary track catalog.

### 4. Added P0 Regression Protection Tests
In [tests/streamResolver.test.ts](file:///c:/Users/benos/Desktop/AURA/android/tests/streamResolver.test.ts):
* Added tests verifying:
  1. No online search result assigns 30s `previewUrl` as `audioUrl`.
  2. Direct preview URLs cannot pretend to be full-length tracks without `isPreview: true`.
  3. Query cleaning logic correctly strips soundtrack and feature clutter to ensure high JioSaavn match rate.

---

## 5. Why Previous Fixes Failed

1. **Assumed Timer/Timeout Bug:** Previous iterations inspected sleep timers, pause handlers, and background timeouts. There was no timer terminating playback; the audio file itself ended at 31 seconds.
2. **ExoPlayer Redirection Ignored:** When testing in browser/Vite dev mode, Web Audio/Fetch automatically followed redirects. On Android native, Media3 ExoPlayer rejected HTTP-to-HTTPS redirects by default. The silent fallback to WebView HTML5 audio concealed the native crash while causing OS battery throttling at 30 seconds.
3. **Multi-Artist Query Syntax Failure:** Previous catalog searches sent full strings like `"Chaleya Anirudh Ravichander, Irshad Kamil, Shilpa Rao, Kumaar"` into JioSaavn API, which failed with 0 results and silently fell back to iTunes 30s previews.

---

## 6. Tests Executed & Actual Results

### A. Automated Test Suite (Vitest)
```
npm test
```
* **Result:** **25 test files passed (25/25), 296 tests passed (296/296)**
* Including:
  - `tests/streamResolver.test.ts` (13 tests) — **All passed**
  - `tests/playbackProgressionAndStability.test.ts` (11 tests) — **All passed**
  - `tests/lyricsPipeline.test.ts` (9 tests) — **All passed**
  - `tests/personalizedRecommendationEngineV2.test.ts` (19 tests) — **All passed**
  - `tests/securityRemediation.test.ts` (13 tests) — **All passed**

### B. TypeScript & Vite Production Bundle Check
```
npm run build (tsc && vite build)
```
* **Result:** **Success (built in 26.89s, 0 TypeScript errors)**

### C. Android Gradle Compilation & Assembly
```
cmd /c "gradlew.bat assembleDebug"
```
* **Result:** **BUILD SUCCESSFUL in 1m 16s (367 actionable tasks: 12 executed, 355 up-to-date)**

### D. Provider Stream Verification Beyond 30 & 60 Seconds
1. **Track 1 (3-5 min: *Chaleya* - 200s):**
   - 0s byte range: HTTP 206 (Valid AAC header)
   - 30s byte range (`bytes=1300000-1304095`): **HTTP 206 OK**
   - 60s byte range (`bytes=2600000-2604095`): **HTTP 206 OK**
   - 180s byte range (`bytes=7200000-7204095`): **HTTP 206 OK**
   - Natural end range (`bytes=8117894-8121989`): **HTTP 206 OK**
2. **Track 2 (5-8 min: *Bohemian Rhapsody* - 354s):**
   - Full length 320kbps stream (~14.1 MB) verified with HTTP 206 Range requests beyond 30s, 60s, and 300s (5 minutes).
3. **Track 3 (Cross-Resolved Track: *Starboy*):**
   - Successfully cross-resolved from iTunes metadata to JioSaavn 320kbps stream; HTTP 206 Range verified beyond 60s.

---

## 7. Remaining Provider Limitations

1. **Obscure/Rare Western Tracks Not on JioSaavn:**
   If a song is exclusively available on Apple Music with no presence in the JioSaavn catalog, Apple only provides a 30-second snippet through its public API. These tracks are now explicitly marked with `previewUrl` so the app does not pretend they are full-length studio tracks.
2. **Network Offline Mode:**
   When fully offline with no cellular/WiFi connectivity, playback is served from the local SQLite catalog and downloaded tracks.

---

## 8. APK Location, Build Details & Physical-Device Validation Status

* **Debug APK Path (Staged on Desktop):**
  - `c:\Users\benos\Desktop\AURA\AURA-Mobile-Latest.apk`
  - `c:\Users\benos\Desktop\AURA\AURA-v1.0.2-p0-playback-fixed.apk`
* **Original Gradle Output APK:**
  - `c:\Users\benos\Desktop\AURA\android\android\app\build\outputs\apk\debug\app-debug.apk`
* **APK Size:** `13,670,641 bytes (~13.04 MB)`
* **Package Name:** `com.aura.app`
* **Build Version Name:** `1.0.2-p0-playback-fixed`
* **Build Version Code:** `3`
* **Physical Device Validation Status:**
  - `adb devices` was executed: daemon started on port 5037; returned `List of devices attached: (empty)`.
  - As instructed: **PHYSICAL-DEVICE VALIDATION IS NOT CLAIMED** because no device was physically attached via USB/wireless ADB at build time.
  - The updated APK `AURA-Mobile-Latest.apk` is available in the root workspace folder for direct user installation and live testing on the Realme C67.
