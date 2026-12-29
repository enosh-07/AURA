# AURA MOBILE — BACKEND MODULES ARCHITECTURE

**Document Reference:** `AURA_BACKEND_MODULES.md`  
**Classification:** Backend Systems & Micro-Server Architecture  
**Execution Contexts:** Android Embedded Java Loopback Server (`127.0.0.1:4000`) & Desktop Node/Express Backend  
**Security Boundary:** Token-Gated Local IPC with Dynamic Origin Reflection  

---

## 1. BACKEND TOPOLOGY & PHILOSOPHY

```
+----------------------------------------------------------------------------------------------------+
|                                    AURA BACKEND TOPOLOGY                                           |
|                                                                                                    |
|  [ ANDROID MOBILE RUNTIME ]                                                                        |
|     WebView Client (React)                                                                         |
|        |                                                                                           |
|        | HTTP REST over 127.0.0.1:4000 (with X-Aura-Loopback-Token)                                |
|        v                                                                                           |
|     AuraEmbeddedServer.java (Multi-Threaded ServerSocket)                                          |
|        +---> AuraDatabaseHelper.java (SQLite dev.db in Android Sandbox)                            |
|        +---> Provider Adapters (JioSaavn DES Decryptor, Apple Metadata Parser)                     |
|        +---> Stream Token & 302 Redirection Engine (Direct CDN Handoff)                            |
|                                                                                                    |
|  [ DESKTOP TAURI RUNTIME ]                                                                         |
|     Tauri WebView Client (React)                                                                   |
|        |                                                                                           |
|        | HTTP REST over 127.0.0.1:4000                                                             |
|        v                                                                                           |
|     Node.js / Express Backend (desktop/backend/src/server.ts)                                      |
|        +---> Prisma ORM (SQLite / PostgreSQL)                                                      |
|        +---> Multi-Source Provider Engine & Audio Intelligence Pipeline                            |
+----------------------------------------------------------------------------------------------------+
```

AURA Mobile employs an **in-process embedded micro-server architecture**. Rather than bundling a heavy Node.js or Python runtime inside the Android APK (which would inflate APK size by >60MB and consume severe background RAM), AURA runs a zero-dependency Java HTTP REST server (`AuraEmbeddedServer.java`) directly inside Android's Dalvik/ART virtual machine.

---

## 2. EMBEDDED LOCAL SERVER MODULES (`AuraEmbeddedServer.java`)

### 2.1 ServerSocket Lifecycle & Port Escalation
- **Binding Address:** Strictly `127.0.0.1` (loopback only; never binds `0.0.0.0`).
- **Port Escalation Strategy:** Attempts to bind port `4000`. If occupied by another application or previous orphaned process, it steps incrementally through `4001..=4010`.
- **Concurrency:** Managed by an `ExecutorService` thread pool (`Executors.newCachedThreadPool()`) with a connection timeout of 10 seconds per socket.

### 2.2 Endpoint Dispatcher Matrix

| Method | Endpoint Route | Access Policy | Handler Function | Purpose |
|---|---|---|---|---|
| `GET` | `/api/v1/health` | **Public** | `handleHealth()` | Health check, server uptime, bound port. |
| `GET` | `/api/v1/tracks` | Token Required | `handleGetTracks()` | Queries local SQLite catalog tracks. |
| `GET` | `/api/v1/tracks/online/search` | **Public** | `handleOnlineSearch()` | Multi-provider online search query. |
| `GET` | `/api/v1/tracks/online/trending`| **Public** | `handleOnlineTrending()` | Regional trending songs and top charts. |
| `GET` | `/api/v1/tracks/online/artist/:id` | **Public** | `handleArtistDiscography()` | Deep discography for specific artist. |
| `GET` | `/api/v1/tracks/online/album/:id` | **Public** | `handleAlbumDetails()` | Full tracklist and album metadata. |
| `GET` | `/api/v1/tracks/online/:id/stream` | **Public** | `handleStreamResolution()` | Resolves audio stream and issues `HTTP 302` redirect. |
| `GET` | `/api/v1/recommendations/home` | **Public** | `handleHomeRecommendations()` | Generates personalized mixes and carousels. |
| `GET` | `/api/v1/playlists` | Token Required | `handleGetPlaylists()` | Retrieves user custom playlists from SQLite. |
| `POST`| `/api/v1/playlists` | Token Required | `handleCreatePlaylist()` | Creates custom playlist in SQLite. |
| `POST`| `/api/v1/likes` | Token Required | `handleToggleLike()` | Persists track like/unlike in SQLite. |
| `POST`| `/api/v1/recommendations/events`| **Public** | `handleRecordEvent()` | Records listening telemetry into SQLite event table. |

---

## 3. STREAM RESOLUTION & MEDIA REDIRECTION STRATEGY

### Why AURA Does NOT Proxy Every Audio Byte
Proxying audio bytes through the local embedded server creates a severe performance bottleneck:
- Triples memory copies (CDN Socket -> Java Buffer -> Loopback Socket -> ExoPlayer Buffer).
- Squeezes battery and CPU resources during high-bitrate FLAC or 320kbps streams.
- Threatens buffer underruns when the phone is under heavy OS scheduling load.

### The Direct CDN Redirect Strategy (`HTTP 302 Found`)
1. ExoPlayer requests stream from local server:  
   `GET http://127.0.0.1:4000/api/v1/tracks/online/saavn_101/stream?tier=HIGH`
2. Embedded server validates cache, decrypts provider audio token, and responds with:  
   `HTTP/1.1 302 Found`  
   `Location: https://aac.saavncdn.com/492/song_320.mp4`
3. ExoPlayer natively follows the redirect directly to the high-speed CDN edge node using hardware network acceleration (`DefaultHttpDataSource`).
4. `setAllowCrossProtocolRedirects(true)` in `AuraPlaybackService.java` ensures the transition from loopback HTTP to CDN HTTPS succeeds without exception.

---

## 4. PROVIDER ADAPTERS & CIPHER ENGINES

### 4.1 JioSaavn Provider Adapter
- **Decryption Standard:** DES-ECB with PKCS5 padding using key `38346591`.
- **Quality Variant Engine:**
  - `_320.mp4` (High / 320kbps AAC in MP4 container)
  - `_160.mp4` (Standard / 160kbps AAC)
  - `_96.mp4`  (Low / 96kbps AAC)
- **Token Cache:** `ConcurrentHashMap<String, String>` caches resolved URLs with a 4-hour expiration window.

### 4.2 Apple iTunes / Apple Music Adapter
- **Endpoint:** `https://itunes.apple.com/search`
- **Catalog Role:** High-resolution cover artwork (600x600bb) and release metadata.
- **Preview Resolution:** Tracks tagged with Apple IDs are cross-resolved against JioSaavn using normalized title + primary artist to fetch genuine full-length audio masters.

---

## 5. LOCAL PERSISTENCE ENGINE (`AuraDatabaseHelper.java`)

- **Database:** SQLite `dev.db` managed via `SQLiteOpenHelper`.
- **Database Version:** `4`.
- **Thread Safety:** Single synchronized helper instance ensures concurrent WebView fetch calls and native service queries never encounter SQLite lock errors.
- **Idempotent Cleansing:** On database opening, fabricated test tracks (`track-sample-%`) are purged, guaranteeing production integrity.
