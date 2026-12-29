# AURA MOBILE — TARGET SYSTEM ARCHITECTURE

**Document Reference:** `AURA_TARGET_SYSTEM_ARCHITECTURE.md`  
**Classification:** Master Architecture Blueprint  
**Target Domain:** Production-Grade Cross-Platform Mobile Music Streaming  
**Inspiration:** Commercial Architecture of Spotify & JioSaavn  
**Audience:** Principal Architects, Systems Engineers, Audio Engineers, QA Leads  

---

## 1. ARCHITECTURAL VISION & CORE PRINCIPLES

AURA Mobile is engineered to deliver a seamless, high-fidelity music streaming experience across Android and cross-platform desktop targets. Taking inspiration from the architectural maturity of Spotify (e.g., Hermes/Audio-Core, Spotify Connect, declarative player state machines) and JioSaavn (dynamic regional CDN delivery, rich multi-tier catalog indexing, multi-language music discovery), the target system architecture is built on six inviolable pillars:

```
+----------------------------------------------------------------------------------------------------+
|                                    AURA TARGET PILLARS                                             |
|                                                                                                    |
|  1. AUTHORITATIVE NATIVE PLAYBACK      - Hardware-level ExoPlayer playback with zero JS timer      |
|                                          reliance in background/lock-screen states.                |
|  2. CANONICAL MUSIC IDENTITY           - Stable, provider-agnostic track and artist entities       |
|                                          with multi-provider stream fallback.                      |
|  3. REAL AUDIO QUALITY TELEMETRY       - Truthful bitrates, verified codecs, and bit-perfect       |
|                                          hardware bypass when requested.                           |
|  4. ROBUST SEARCH & DEEP DISCOGRAPHY   - Resilient parallel queries, deep pagination, and rich     |
|                                          empty/retry states with zero silent drops.                |
|  5. DURABLE PERSISTENCE & SYNC         - Offline-first local reads (SQLite/IDB) with idempotent    |
|                                          cloud mutations and conflict resolution.                  |
|  6. PRIVACY-PRESERVING INTELLIGENCE    - Real signals-driven recommendations, offline event queues |
|                                          and zero fabricated listening history.                   |
+----------------------------------------------------------------------------------------------------+
```

---

## 2. END-TO-END TARGET TOPOLOGY

```mermaid
flowchart TD
    subgraph UI_LAYER["Presentation Layer (React 18.3 + Tailwind)"]
        Shell["Shell & Layout"]
        Views["Active Views (Home, Search, Artist, Album, Library, Profile)"]
        Players["MiniPlayer / FullscreenPlayer / AudioQualityPanel"]
        Stores["Zustand State Stores (AudioStore, LibraryStore, TasteProfileStore)"]
    end

    subgraph COORDINATION["Single Playback Coordinator (TypeScript Core)"]
        Coordinator["PlaybackCoordinator.service.ts"]
        TokenGen["Monotonic Transaction Token Generator"]
        QueueMgr["QueueManager (Context / User / Radio Tiers)"]
    end

    subgraph BRIDGE["Capacitor 8.5 Native Bridge IPC"]
        ExoPlugin["AuraExoPlayerPlugin.java"]
        BackendPlugin["AuraBackendPlugin.java"]
    end

    subgraph NATIVE_CORE["AndroidX Media3 Native Audio Core (Java / C++)"]
        MediaSession["MediaSession & MediaSessionService"]
        ExoPlayer["ExoPlayer 1.5.1 Audio Engine"]
        Lookahead["2-Item Lookahead Native Playlist"]
        AudioFX["AuraAudioEffectsManager (10-Band EQ, BassBoost, Virtualizer)"]
        AudioHAL["Android Audio HAL / ALSA Output"]
    end

    subgraph LOCAL_BACKEND["Embedded Local Server (127.0.0.1:4000)"]
        Server["AuraEmbeddedServer.java (Secure Loopback)"]
        SQLite["AuraDatabaseHelper.java (dev.db SQLite)"]
        Resolver["StreamResolver & Decryptor"]
    end

    subgraph CLOUD_NET["External Cloud & Streaming CDNs"]
        Supabase["Supabase Cloud (PostgreSQL RLS, Auth, Realtime Sync)"]
        SaavnCDN["JioSaavn CDN (320k / 160k AAC Streams)"]
        AppleCDN["Apple Music / iTunes (Artwork & Catalog Metadata)"]
        Lrclib["LRCLIB & Translation API (Timed Synchronized Lyrics)"]
    end

    UI_LAYER --> COORDINATION
    COORDINATION --> BRIDGE
    BRIDGE --> NATIVE_CORE
    NATIVE_CORE --> AudioHAL
    COORDINATION --> LOCAL_BACKEND
    LOCAL_BACKEND --> CLOUD_NET
    COORDINATION -.-> CLOUD_NET
    NATIVE_CORE -.-> SaavnCDN
```

---

## 3. CORE ARCHITECTURAL MODULES

### Module 1: The Single Playback Coordinator
- **Role:** Eliminates dual-playback race conditions, stale closures, and conflicting event handlers.
- **Contract:**
  - Every playback request is issued a globally unique, monotonically increasing `TransactionID` (`BigInt` / incrementing integer).
  - Any asynchronous response (network token fetch, cache check, provider cross-resolution) must check its `TransactionID` against `activeTransactionId`. If mismatched, execution halts immediately.
  - The native player is the single source of truth for:
    1. Active playing track ID.
    2. Exact playback position and buffer progress.
    3. Live decoded audio format (codec, sample rate, channel count, bitrate).
  - React UI components only subscribe to the coordinator; they never trigger raw audio element operations directly.

### Module 2: The Two-Item Lookahead Native Playlist
- **Role:** Guarantees gapless transitions and eliminates Android 14 Doze / battery-management thread freezing.
- **Contract:**
  - ExoPlayer's playlist contains exactly two items at all times:
    - Index 0: Currently playing media item.
    - Index 1: Next queued lookahead item (pre-resolved stream URL, title, artist, artwork).
  - When Index 0 finishes, ExoPlayer transitions natively inside the C++/Java audio stack via `onMediaItemTransition(REASON_AUTO)`.
  - Android OS maintains wake locks because ExoPlayer never enters `STATE_ENDED`.
  - Native service dispatches an asynchronous event to the React bridge to update UI pointers once the WebView thread is unthrottled.

### Module 3: Stream Resolution & Quality Engine
- **Role:** Resolves canonical track IDs into playable audio streams while honoring user quality settings and provider capabilities.
- **Contract:**
  - JioSaavn: Resolves decrypted 320kbps MP4/AAC for `HIGH`, 160kbps for `STANDARD`, and 96kbps for `LOW`.
  - Apple iTunes: Treats iTunes preview URLs (`audio-ssl.itunes.apple.com`) strictly as 30-second samples; automatically cross-resolves full tracks to JioSaavn studio masters using normalized search. If unavailable, flags track as `isPreview: true` to prevent false duration claims.
  - Media3 HttpDataSource: Configured with `allowCrossProtocolRedirects = true`, 15-second connect timeout, 20-second read timeout, and automated HTTP 206 Byte-Range request management.

### Module 4: Unified Music Catalogue (Canonical Identity)
- **Role:** Normalizes tracks from diverse sources into stable, deduplicated entities.
- **Entities:**
  - `CanonicalTrack`: UUID, ISRC, Clean Title, Primary Artist, Album, Duration, Release Year, Language.
  - `ProviderTrackMapping`: `canonical_id`, `provider` (`saavn` | `itunes` | `local` | `spotify`), `provider_track_id`, `stream_tier_map`, `verified_lossless`.
  - `CanonicalArtist`: UUID, Name, Normalized Slug, Monthly Listeners, Discography Index.
  - `CanonicalAlbum`: UUID, Title, Artist UUID, Release Date, Total Tracks, Artwork URL.

### Module 5: Storage and Cloud Synchronisation
- **Role:** Offline-first durability with seamless multi-device synchronization.
- **Contract:**
  - Local reads are always fulfilled synchronously or near-instantaneously from IndexedDB (WebView) and SQLite `dev.db` (native).
  - Write operations append to a durable `PendingMutations` table with exponential retry.
  - Background synchronization workers push pending mutations to Supabase PostgreSQL when online.
  - Strict account isolation via Supabase Row Level Security (RLS).

---

## 4. FAILURE MODES & ARCHITECTURAL MITIGATIONS

| Failure Mode | Identified Root Cause | Target Architectural Mitigation |
|---|---|---|
| **Wrong song starts playing** | Asynchronous resolution race or `PLAYLIST_CHANGED` transition callback misfiring. | Monotonic `TransactionID` guards + strict `MEDIA_ITEM_TRANSITION_REASON_AUTO` filtering. |
| **Songs stop at ~30s** | Masquerading Apple preview URLs or cross-protocol 302 redirect rejection. | Cross-resolution to full CDN masters + `allowCrossProtocolRedirects(true)` in ExoPlayer. |
| **Silent empty search results** | Unauthenticated loopback requests or transient provider timeouts. | Whitelisted catalog endpoints + parallel client-side fallback to JioSaavn/iTunes APIs. |
| **Notification buttons missing** | Lack of `MediaStyle` notification actions and single-item command restrictions. | Native `MediaStyleNotificationHelper` + override `onConnect` to declare transport commands available. |
| **Doze mode stops playback** | Single-item playlist allows ExoPlayer to enter `STATE_ENDED`, releasing wake locks. | Two-item native lookahead queue preloading upcoming track at Index 1. |
| **False audio quality claims** | Static UI badges disconnected from actual stream codecs. | Live HAL telemetry querying `ExoPlayer.getAudioFormat()` and reporting actual delivered bitrates. |

---

## 5. SYSTEM ARCHITECTURE SUMMARY

The target architecture transforms AURA Mobile into a resilient, commercial-grade music streaming application. By anchoring playback to AndroidX Media3, decoupling UI from asynchronous stream resolution via a Single Playback Coordinator, and enforcing canonical metadata normalization, AURA achieves parity with top-tier production streaming platforms.
