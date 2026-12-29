# AURA MOBILE — CANONICAL CATALOGUE DATA MODEL

**Document Reference:** `AURA_CATALOGUE_DATA_MODEL.md`  
**Classification:** Database Schema & Music Entity Specification  
**Architecture:** Canonical Music Identity Layer with Multi-Provider Mapping  
**Compliance Target:** Spotify Hermes / JioSaavn Multi-Entity Data Standards  

---

## 1. ENTITY RELATIONSHIP MODEL

```mermaid
erDiagram
    CANONICAL_TRACK ||--o{ PROVIDER_TRACK_MAPPING : "mapped to"
    CANONICAL_TRACK }o--|| CANONICAL_ALBUM : "belongs to"
    CANONICAL_TRACK }o--|{ CANONICAL_ARTIST : "performed by"
    CANONICAL_ALBUM }o--|| CANONICAL_ARTIST : "primary artist"
    PROVIDER_TRACK_MAPPING ||--o{ AUDIO_SOURCE : "supplies"
    CANONICAL_TRACK ||--o{ USER_LIKED_TRACK : "liked by"
    CANONICAL_TRACK ||--o{ PLAYLIST_TRACK : "included in"

    CANONICAL_TRACK {
        uuid id PK
        string isrc UK "Optional international identifier"
        string title "Clean normalized title"
        string raw_title "Original provider title"
        int duration_sec "Canonical duration in seconds"
        string language "Primary language code"
        string primary_genre "Canonical genre"
        int release_year
        boolean is_explicit
        timestamp created_at
    }

    PROVIDER_TRACK_MAPPING {
        uuid id PK
        uuid canonical_track_id FK
        string provider "saavn | itunes | local | spotify"
        string provider_track_id "Unique ID on provider platform"
        string provider_stream_token "Encrypted media token"
        string provider_artwork_url "Highest resolution artwork"
        boolean is_preview_only "True for Apple 30s samples"
        json metadata_payload "Raw provider JSON dump"
    }

    AUDIO_SOURCE {
        uuid id PK
        uuid mapping_id FK
        string quality_tier "LOW | STANDARD | HIGH | LOSSLESS | HI_RES"
        string codec "AAC | MP3 | FLAC | OPUS"
        int bitrate_kbps
        int sample_rate_hz
        int bit_depth
        string cdn_url "Resolved audio stream URL"
        timestamp expires_at
    }

    CANONICAL_ARTIST {
        uuid id PK
        string name "Clean artist name"
        string normalized_slug UK
        string avatar_url
        string bio
        json external_urls
    }

    CANONICAL_ALBUM {
        uuid id PK
        string title
        uuid primary_artist_id FK
        string release_type "album | single | ep | compilation"
        string release_date
        int total_tracks
        string cover_artwork_url
    }
```

---

## 2. CANONICAL IDENTIFIER GENERATION & MAPPING ALGORITHM

### 2.1 Deterministic Identity Generation
When a track is ingested from an online provider (JioSaavn / iTunes / Local scan):
1. **ISRC Match:** If the provider delivers a valid International Standard Recording Code (`ISRC`, e.g. `USUM71900764`), `canonical_id` is queried by ISRC.
2. **Normalized Composite Hash:** If ISRC is absent, a deterministic SHA-256 slug is computed:
   ```typescript
   function computeCanonicalKey(title: string, primaryArtist: string, durationSec: number): string {
     const cleanTitle = normalizeString(title);
     const cleanArtist = normalizeString(primaryArtist);
     // Quantize duration to 3-second buckets to accommodate minor silence padding
     const quantizedDuration = Math.round(durationSec / 3) * 3;
     return sha256(`${cleanTitle}__${cleanArtist}__${quantizedDuration}`);
   }
   ```

### 2.2 Safeguards Against Incorrect Merging
Music platforms frequently corrupt user libraries by collapsing distinct song variants into a single entity. AURA explicitly forbids merging if any of the following conditions are met:
- **Remix vs Original:** If title contains `"Remix"`, `"VIP"`, or `"Club Mix"`, it receives an independent canonical ID.
- **Live Recording vs Studio Master:** If title contains `"Live"`, `"Acoustic"`, or `"Unplugged"`, it is quarantined from the studio track.
- **Remaster vs Original:** Remasters share musical composition but retain unique `AudioSource` records to preserve master fidelity choices.
- **Duration Discrepancy:** If durations diverge by more than 5 seconds, automatic deduplication is aborted.

---

## 3. SQLITE DATABASE SCHEMA (`AuraDatabaseHelper.java`)

```sql
-- Track master table
CREATE TABLE IF NOT EXISTS Track (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    album TEXT NOT NULL,
    duration INTEGER NOT NULL,
    genre TEXT,
    artworkUrl TEXT,
    audioFileUrl TEXT,
    playCount INTEGER DEFAULT 0,
    isLossless INTEGER DEFAULT 0,
    qualityTier TEXT DEFAULT 'STANDARD',
    createdAt TEXT
);

-- Provider Mapping table (Multi-source resolution)
CREATE TABLE IF NOT EXISTS ProviderTrackMapping (
    id TEXT PRIMARY KEY,
    canonicalTrackId TEXT NOT NULL,
    provider TEXT NOT NULL,
    providerTrackId TEXT NOT NULL,
    isVerifiedFullLength INTEGER DEFAULT 1,
    cachedStreamUrl TEXT,
    cachedExpiresAt INTEGER,
    UNIQUE(provider, providerTrackId),
    FOREIGN KEY(canonicalTrackId) REFERENCES Track(id) ON DELETE CASCADE
);

-- User Liked Songs
CREATE TABLE IF NOT EXISTS UserLikedTrack (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    trackId TEXT NOT NULL,
    createdAt TEXT,
    UNIQUE(userId, trackId),
    FOREIGN KEY(trackId) REFERENCES Track(id) ON DELETE CASCADE
);

-- Playlists & Playlist Track Ordering
CREATE TABLE IF NOT EXISTS Playlist (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    coverUrl TEXT,
    isPublic INTEGER DEFAULT 0,
    ownerId TEXT,
    createdAt TEXT,
    updatedAt TEXT
);

CREATE TABLE IF NOT EXISTS PlaylistTrack (
    id TEXT PRIMARY KEY,
    playlistId TEXT NOT NULL,
    trackId TEXT NOT NULL,
    position INTEGER NOT NULL,
    addedAt TEXT,
    UNIQUE(playlistId, trackId),
    FOREIGN KEY(playlistId) REFERENCES Playlist(id) ON DELETE CASCADE,
    FOREIGN KEY(trackId) REFERENCES Track(id) ON DELETE CASCADE
);
```

---

## 4. MIGRATION SAFETY & REVERSIBILITY

- SQLite database migrations use sequential schema versions (`DATABASE_VERSION = 4 -> 5`).
- Migrations run inside a transactional block (`db.beginTransaction()`).
- Data transformations create temporary mirror tables (`Track_v5_temp`), migrate data with verification checks, and drop old tables only upon successful verification.
- User library references (liked tracks and playlist associations) are preserved across all schema upgrades.
