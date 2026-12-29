# AURA Complete Music Catalogue Architecture Report

**Document Status:** Production Reference  
**Scope:** Canonical Entity Modeling, Multi-Market Indexing, Confidence-Weighted Deduplication & Playback Separation  
**Engine Implementation:** `android/src/services/musicCatalogue.service.ts`  
**Data Contracts:** `android/src/types/musicDiscovery.types.ts`  

---

## 1. Executive Summary

A core failure mode of previous music recommendation systems was candidate sparsity: relying on sparse local libraries or single-query online searches resulted in meager 2-3 song widgets. The AURA Complete Music Catalogue architecture solves this by establishing a persistent, large-scale canonical indexing engine that continuously harvests candidate pools across 9 regional and international markets, performs confidence-based deduplication across heterogeneous providers (JioSaavn, Apple iTunes, local storage), and strictly separates recommendation metadata from transient audio stream URLs.

---

## 2. Canonical Identity System

To eliminate provider-specific ID fragmentation without data loss, AURA defines three canonical entity layers:

### 2.1 Canonical Artist (`CanonicalArtist`)
- **Canonical ID:** Deterministic hash `artist_${normalized_name}` (e.g., `artist_anirudh_ravichander`).
- **Alternate Names:** Preserves aliases, regional language spellings, and transliterations.
- **Provider Mappings:** Maps external provider IDs (`jiosaavn: '456208'`, `itunes: '4883492'`).
- **Discography Summary:** Live counters for albums, singles, EPs, soundtracks, and total indexed tracks with earliest/latest release years and completeness confidence.
- **Related Nodes:** Graph pointers to verified peer artists.

### 2.2 Canonical Track (`CanonicalTrack` / `Track`)
- **Canonical ID:** Generated via multi-attribute tuple quantization:
  $$\text{ID} = \text{canon\_} + \text{clean\_title} + \text{"\_\_"} + \text{primary\_artist} + \text{"\_b"} + \lfloor \text{duration} / 3 \rfloor$$
- **Primary & Contributing Artists:** Normalizes `"Artist A, Artist B feat. Artist C"` into `{ primary: 'Artist A', all: ['Artist A', 'Artist B', 'Artist C'] }`.
- **Duration Bucket Quantization:** Quantized to 3-second tolerance windows to bridge provider encoding offsets.
- **Audio Stream Decoupling:** The canonical record never hardcodes temporary CDN stream tokens. The stream resolver dynamically authenticates Media3 ExoPlayer streams at playback time.

### 2.3 Canonical Album (`CanonicalAlbum`)
- **Canonical ID:** `album_${normalized_title}__${normalized_artist}_${year}`.
- **Release Classification:** Distinguishes full albums, singles ($\le 2$ tracks), EPs ($3-4$ tracks), film soundtracks, compilations, and remixes.

---

## 3. Confidence-Weighted Deduplication Pipeline

When the catalogue indexes tracks from JioSaavn and Apple iTunes, matching is evaluated through a multi-factor confidence model:

```mermaid
graph TD
    A[Raw Provider Track] --> B[String Normalizer & Noise Stripper]
    B --> C[Extract Primary Artist & Contributing List]
    C --> D[Compute 3s Duration Bucket]
    D --> E{Match Existing Canonical Record?}
    E -- Yes --> F[Merge High-Res Artwork & Audio Streams]
    E -- No --> G[Register New Canonical Entity]
    F --> H[Update Artist & Genre Directories]
    G --> H
```

### Deduplication Rules:
1. **Never match on Title alone:** Avoids collapsing different songs with generic titles (e.g., "Intro", "Theme", "Alive").
2. **Noise Stripping:** Strips common metadata noise including `(From "Movie")`, `(Original Motion Picture Soundtrack)`, `[Official Video]`, and `- Remastered`.
3. **Stream Enrichment:** If JioSaavn supplies a playable URL and Apple iTunes supplies a 600x600 artwork URL, the canonical record merges both assets seamlessly.

---

## 4. Multi-Market Candidate Harvesting

To guarantee that recommendation feeds never starve, `MusicCatalogueService` executes automated multi-market candidate harvesting across 10 strategic regional and genre clusters:

| Cluster | Target Market | Language | Seed Queries |
|---|---|---|---|
| **National Trending** | Nationwide India | All | `trending hits`, `top songs india` |
| **Tollywood** | Andhra Pradesh & Telangana | Telugu | `telugu hits pushpa rrr devara thaman` |
| **Kollywood** | Tamil Nadu | Tamil | `tamil hits leo jailer anirudh vijay` |
| **Bollywood** | Pan-India Hindi | Hindi | `hindi hits arijit singh pritam bollywood` |
| **Punjabi Pop** | Punjab & Global Diaspora | Punjabi | `punjabi hits sidhu moosewala diljit dosanjh` |
| **Mollywood** | Kerala | Malayalam | `malayalam hits sushin shyam avesham` |
| **Sandalwood** | Karnataka | Kannada | `kannada hits kgf charlie ravi basrur` |
| **Global Hits** | International Billboard | English | `billboard top international hits the weeknd` |
| **Evergreen Classics** | Historical India | All | `all time classics a r rahman ilaiyaraaja` |
| **Focus & Lo-Fi** | Ambient & Instrumental | All | `lo-fi chill beats focus flow synthwave` |

The index maintains a minimum pool of 120–300 candidate tracks in memory with a 30-minute stale-while-revalidate TTL.

---

## 5. Playback Separation & Stream Integrity

1. **Decoupled Identity:** Track recommendation metadata is completely independent of transient audio tokens.
2. **Media3 ExoPlayer Streaming:** Playback uses AURA's native loopback authentication proxy, DES-ECB decryption for JioSaavn streams, and local cache fallback.
3. **Queue Lookahead:** Next-track pre-buffering operates seamlessly without re-querying the recommendation engine for each track change.
