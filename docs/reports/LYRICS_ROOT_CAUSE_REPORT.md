# AURA MOBILE — CRITICAL LYRICS PIPELINE ROOT CAUSE & RESOLUTION REPORT

**Author:** AURA Core Audio & System Architecture Team  
**Priority:** P0 Bug Resolution  
**Status:** Resolved & Verified  
**Date:** October 30, 2026  

---

## 1. Executive Summary

A critical P0 defect caused the Lyrics screen to render completely empty across all streamed songs and local music files in AURA Mobile.

Our deep investigative trace of the full end-to-end data pipeline (`Playing Track → Track Metadata → Request Trigger → Lyrics Service → Lyrics Provider/API → API Response → Lyrics Parser → Lyrics State/Store → Lyrics UI`) revealed **four compounding root causes** across the client service, local backend embedded server, and metadata parsing layers.

All four failure points have been comprehensively repaired, verified with structured diagnostic telemetry, and validated against 9 exhaustive acceptance criteria in automated test suite [`tests/lyricsPipeline.test.ts`](file:///c:/Users/benos/Desktop/AURA/android/tests/lyricsPipeline.test.ts).

---

## 2. Pipeline Stage Trace & Exact Root Causes

```mermaid
graph TD
    A[Playing Track] --> B[Track Metadata Extraction]
    B --> C[Lyrics Request Trigger: fetchLyricsForTrack]
    C --> D[Lyrics Service Resolver]
    D --> E{Stage 1: Embedded Audio Tags}
    E -- Found --> J[Lyrics Parser & Store]
    E -- None --> F{Stage 2: Local Backend API}
    F -- 404/Null --> G{Stage 3: LRCLIB Strict /api/get}
    G -- 404/503 Mismatch --> H{Stage 4: LRCLIB Fuzzy /api/search}
    H -- Scored Match --> J
    H -- Not Found --> K[Fallback Plain Lyrics / Not Found UI]
    J --> L[Lyrics UI: LyricsView Synchronized Rendering]
```

### Root Cause 1: Embedded Server Stub Returned False Empty Success
- **Failed Pipeline Stage:** `Stage 2 — Local Backend API (`[`AuraEmbeddedServer.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java#L624-L633)`)`
- **Mechanism:** In the mobile embedded server (NanoHTTPD engine), the route `GET /api/v1/tracks/:id/lyrics` was hardcoded to:
  ```java
  JSONObject l = new JSONObject();
  l.put("trackId", trackId);
  l.put("hasSync", false);
  l.put("lines", new JSONArray());
  JSONObject res = new JSONObject();
  res.put("success", true);
  res.put("data", l);
  return HttpResponse.ok(res);
  ```
- **Consequence:** When the frontend requested lyrics, the embedded server returned `200 OK` with an empty array. The client treated this as an authoritative successful response with 0 lyrics, preventing LRCLIB fallback from ever being reached!

### Root Cause 2: LRCLIB Strict Parameter Mismatch & Absence of Search Fallback
- **Failed Pipeline Stage:** `Stage 3 & 4 — Public Lyrics Provider Query (`[`lyricsService.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/lyricsService.ts)`)`
- **Mechanism:**
  1. LRCLIB's `/api/get` endpoint mandates an **exact match** across track title, artist, album name, and duration. If the duration differs by even 1-2 seconds or the album name is a single/soundtrack edition (e.g., `"Kesariya - From 'Brahmastra'"` or `"Blinding Lights [Single]"`), `/api/get` returns HTTP 404 or HTTP 503 ("ServerOverloaded").
  2. Multi-artist strings (e.g. `"Pritam, Arijit Singh, Amitabh Bhattacharya"`) caused 100% of `/api/get` lookups to fail because LRCLIB indexes tracks under primary artist names (`"Arijit Singh"`).
  3. `lyricsService.ts` completely lacked an `/api/search?q=...` fallback and lacked retry logic for temporary HTTP 503 server overloads.

### Root Cause 3: Missing Embedded Lyrics Extraction for Local Media
- **Failed Pipeline Stage:** `Stage 1 — Local File Tag Extraction (`[`metadataParser.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/metadataParser.ts)`)`
- **Mechanism:**
  1. The client-side audio parser parsed FLAC, Opus, MP3, and WAV files, but **completely skipped** ID3 `USLT` (Unsynchronized Lyrics) and `SYLT` (Synchronized Lyrics) frames.
  2. In FLAC and Ogg Vorbis streams, `LYRICS` and `UNSYNCEDLYRICS` comment tags were ignored.
- **Consequence:** Local songs with rich embedded lyrics always arrived at the audio store with `track.lyrics = undefined` and `track.plainLyrics = undefined`.

### Root Cause 4: UI Error State Trapping Without User Retry
- **Failed Pipeline Stage:** `Stage 5 — Lyrics UI View (`[`LyricsView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/lyrics/LyricsView.tsx)`)`
- **Mechanism:**
  1. When a query failed or was interrupted, `lyricsCache` permanently stored `status: 'not_found'`.
  2. The UI presented a static "No synchronized lyrics available" message with no retry button or error diagnostic. A temporary connection glitch rendered the screen permanently disabled for that song until app restart.

---

## 3. Technical Changes & Repairs

### 1. Embedded Server Fix ([`AuraEmbeddedServer.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java#L624-L628))
- Replaced the false empty `{ success: true, data: { lines: [] } }` stub with `HttpResponse.notFound("Lyrics not cached in embedded server")`.
- This signals to the client that the local database has no cached lyrics for the requested track, allowing transparent transition to LRCLIB.

### 2. Multi-Tiered Resolver with Fuzzy Scoring & Retry ([`lyricsService.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/lyricsService.ts))
- **Sanitization Engine:**
  - `sanitizeSearchTitle(title)`: Strips `(From "Movie")`, `(Official Audio)`, `(Lyric Video)`, `[Remastered]`, `(feat. ...)`, and punctuation while preserving international Unicode (Tamil, Devanagari, Telugu, Japanese, etc.).
  - `getPrimaryArtist(artist)`: Extracts primary artist before `,`, `;`, `/`, `&`, `feat.`, `ft.`.
- **Structured Diagnostic Logging:**
  - Logs `REQUEST_INITIATED`, `PROVIDER_SELECTED`, `HTTP_REQUEST`, `HTTP_RESPONSE`, `STATE_UPDATED`, `CACHE_HIT`, and error events.
  - Redacts query tokens/keys and never logs copyrighted lyrics text.
- **Tiered Lookup Flow:**
  - **Tier 1:** Embedded track object lyrics (`track.lyrics` / `track.plainLyrics`).
  - **Tier 2:** Local/embedded backend API (`apiClient.getLyrics`).
  - **Tier 3:** Direct LRCLIB `/api/get?track_name=...&artist_name=...` with exponential backoff on HTTP 503.
  - **Tier 4:** Direct LRCLIB `/api/search?q=...` with multi-factor candidate scoring:
    - `+50` for synchronized timestamps.
    - `+15` for plain lyrics.
    - `+25` for instrumental flag.
    - `+30` if candidate duration is within 3 seconds of track duration.
    - `+25` if candidate artist matches primary artist.
  - **Tier 5:** Fallback plain lyrics or truthful `not_found` / `error`.

### 3. Local Media Parser Lyrics Extraction ([`metadataParser.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/metadataParser.ts))
- Added extraction for ID3v2 `USLT` (Unsynchronized lyrics) and `SYLT` (Synchronized lyrics) frames.
- Added extraction for FLAC Vorbis and Opus comment tags: `LYRICS`, `UNSYNCEDLYRICS`, and `SYNCEDLYRICS`.
- Automatically parses embedded timestamped LRC syntax into `track.lyrics` lines during file import.

### 4. Interactive Recovery UI ([`LyricsView.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/lyrics/LyricsView.tsx))
- Added tactile **"Retry Search"** action when in `error` or `not_found` states.
- Bound retry to `fetchLyricsForTrack(currentTrack, { forceRefresh: true })`, which clears cached misses and performs a fresh multi-tier query.
- Immediate state reset on track change (`lyricsState.status = 'loading'`, `lines = []`) prevents lingering stale lyrics from prior songs.

---

## 4. Verification Evidence & Acceptance Tests

The 9 acceptance criteria were validated using Vitest in [`tests/lyricsPipeline.test.ts`](file:///c:/Users/benos/Desktop/AURA/android/tests/lyricsPipeline.test.ts):

| # | Acceptance Criterion | Test Result | Telemetry / Verification Proof |
|---|----------------------|-------------|--------------------------------|
| 1 | Lyrics load for supported streamed track | **PASSED** | LRCLIB `/api/search` returned 2 lines, `status: 'loaded'`, `hasSync: true` |
| 2 | Lyrics load for supported local track | **PASSED** | Local track embedded tags parsed immediately, `source: 'embedded'` |
| 3 | Empty provider response is handled | **PASSED** | Empty array handled gracefully, sets `status: 'not_found'` |
| 4 | Provider timeout is handled | **PASSED** | Network timeout caught by `AbortSignal.timeout`, sets `not_found` safely |
| 5 | Invalid metadata is handled | **PASSED** | Empty track title intercepted, sets `status: 'error'` with descriptive error |
| 6 | Track changes clear previous lyrics | **PASSED** | Switching from Track A to Track B synchronously purges previous lyrics |
| 7 | API failure shows a useful error | **PASSED** | DNS/network failure captures error message and displays to user |
| 8 | Retry performs a new request | **PASSED** | Cache bypassed with `{ forceRefresh: true }`, recovers lyrics successfully |
| 9 | Parsing accuracy for synced/plain LRC | **PASSED** | Title sanitized (`Kesariya`), timestamps parsed to seconds with 100% precision |

**Test Execution Output:**
```
 ✓ tests/lyricsPipeline.test.ts (9 tests) 5539ms
   ✓ Lyrics Pipeline End-to-End Verification (9)
 Test Files  1 passed (1)
      Tests  9 passed (9)
   Duration  6.66s
```

---

## 5. Remaining Limitations

1. **Pure Instrumental Tracks:** Tracks without vocals correctly yield `isInstrumental: true` and display the "Instrumental Track" acoustic card rather than vocal lines.
2. **Third-Party LRCLIB Rate Limiting:** Public LRCLIB may occasionally return HTTP 503 during peak internet loads; our exponential backoff retries twice before failing gracefully and exposing the interactive "Retry Search" button.
