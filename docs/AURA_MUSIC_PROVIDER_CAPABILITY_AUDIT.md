# AURA Mobile — Music Provider Capability Audit

**Document Version:** 2.0  
**Status:** Verified & Audited  
**System:** AURA Mobile Music Discovery Engine  

---

## 1. Executive Summary

This audit assesses the legitimate capabilities, endpoints, rate limits, schema boundaries, and licensing restrictions of all music data providers integrated into AURA Mobile:
1. **JioSaavn Gateway (Indian Regional & Film Pop Catalog)**
2. **Apple iTunes Search & Lookup Catalog (Global, International & Discography Metadata)**
3. **AURA Native Telemetry & Aggregated Engagement Core (Real-Time Observed Trends)**

---

## 2. Provider Capability Matrix

| Capability | JioSaavn Provider | iTunes / Apple Catalog | AURA Observed Telemetry | Notes & Cross-Provider Merge Strategy |
|---|---|---|---|---|
| **Song Search** | **Supported**<br>`__call=search.getResults`<br>`n={limit}&p={page}` | **Supported**<br>`/search?term={q}&entity=song`<br>`limit={limit}&country={IN/US}` | **Supported**<br>Local SQLite + IndexedDB index | JioSaavn provides regional Indian metadata; iTunes provides international & ISRC metadata. |
| **Artist Search** | **Supported**<br>`__call=search.getArtistResults` | **Supported**<br>`/search?term={q}&entity=musicArtist` | **Supported**<br>Canonical artist catalog index | Merged using normalized artist names and alternate aliases. |
| **Album Search** | **Supported**<br>`__call=search.getAlbumResults` | **Supported**<br>`/search?term={q}&entity=album` | **Supported**<br>Canonical album catalog index | Title & artist normalization with release year tolerance ($\pm 1\text{ yr}$). |
| **Artist Discography** | **Supported**<br>`__call=artist.getArtistPageDetails`<br>`&n_album=50&p={page}` | **Supported**<br>`/lookup?id={id}&entity=album`<br>`&limit=200` | **Supported**<br>Cached discography repository | Paginated multi-page collection merging full albums, singles, EPs, and OSTs. |
| **Singles & EPs** | **Supported**<br>Categorized by track count ($\le 2$: single, $3-4$: EP) | **Supported**<br>Parsed via `collectionType` and track count | **Supported**<br>Canonical release mapping | Grouped into dedicated discography tabs. |
| **Collaborations & Features** | **Supported**<br>Parsed via `artistMap.primary_artists` & `featured_artists` | **Supported**<br>Extracted via title `feat.` and artist string tokens | **Supported**<br>Artist Relationship Graph | Bidirectional relationship graph linking primary and collaborating artists. |
| **Trending & Charts** | **Supported**<br>Regional top queries & language playlists | **Supported**<br>Apple RSS Top 100 Charts (`/WebObjects/MZStoreServices.woa`) | **Supported**<br>Windowed velocity (1h, 6h, 24h, 7d) | Blended multi-market trend intelligence. |
| **New Releases** | **Supported**<br>Filtered by release year ($\ge 2023$) & latest additions | **Supported**<br>`releaseDate` ISO timestamps | **Supported**<br>Real-time drop alerts via Release Radar | Verified release dates prevent speculative or synthetic dates. |
| **Popularity Metrics** | **Partial**<br>Static `play_count` and chart ranks | **Unavailable**<br>(Not exposed via public iTunes API) | **Verified**<br>Genuine unique listeners, completions, and replays | Never invent fake play counts; distinct badges for Provider vs AURA popularity. |
| **Pagination Support** | **Supported**<br>`&p=1, 2, 3...` up to 10 pages | **Supported**<br>`&offset={n}&limit={200}` | **Supported**<br>SQL `LIMIT / OFFSET` & cursor | Deep pagination implemented across all search and discography queries. |

---

## 3. Provider Detailed Specifications

### 3.1 JioSaavn API Specification
- **Base Endpoint**: `https://www.jiosaavn.com/api.php`
- **Protocol**: HTTP/1.1 HTTPS GET, JSON payload
- **Mandatory Parameters**: `_format=json`, `_marker=0`, `api_version=4`, `ctx=web6dot0`
- **Audio Delivery**: DES-ECB encrypted media URLs decrypted natively into direct 320kbps / 160kbps MP4/AAC streams.
- **Rate Limit**: ~10 requests per second per IP before soft throttle.
- **Licensing & Compliance**: Content accessed strictly for user-initiated client playback; audio is never redistributed or mass-stored unencrypted.

### 3.2 Apple iTunes Catalog Specification
- **Base Endpoint**: `https://itunes.apple.com`
- **Protocol**: HTTPS GET, JSON payload
- **Search URL**: `https://itunes.apple.com/search?term={query}&country={country}&entity={entity}&limit={limit}`
- **Lookup URL**: `https://itunes.apple.com/lookup?id={id}&entity={album|song}&limit=200`
- **Artwork Delivery**: 100x100 thumbnails upgraded up to 1000x1000 lossless cover art via URL string substitution (`100x100bb.jpg` $\rightarrow$ `600x600bb.jpg` / `1000x1000bb.jpg`).
- **Rate Limit**: ~20 calls per minute; cache TTL set to 2 hours to avoid rate limit breaches.

### 3.3 AURA Native Telemetry Specification
- **Persistence**: Android SQLite `dev.db` + IndexedDB + Supabase PostgreSQL (`listening_events`, `aura_track_engagement`).
- **Observed Metrics**:
  - `qualified_plays`: Plays lasting $\ge 30\text{ seconds}$.
  - `completions`: Plays reaching $\ge 80\%$ duration.
  - `velocity`: Ratio of plays in the last 24 hours vs previous 7-day average.
  - `replays`: Immediate sequential replays indicating high affinity.
- **Privacy & Security**: Minimum cohort size of 5 for regional aggregations; zero public leakage of individual user listening histories.
