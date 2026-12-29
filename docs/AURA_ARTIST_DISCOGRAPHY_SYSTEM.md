# AURA Complete Artist Discography Engine Report

**Document Status:** Production Reference  
**Scope:** Deep Multi-Page Pagination, Multi-Provider Merging, Release Classification & Completeness Transparency  
**Implementation:** `android/src/services/artistDiscography.service.ts`  
**UI Integration:** `android/src/components/views/ArtistView.tsx`  
**Contracts:** `android/src/types/musicDiscovery.types.ts`  

---

## 1. Executive Summary

Standard search widgets stop after retrieving 10–20 results, creating an artificially shallow view of an artist's career that omits career-defining singles, early film soundtracks, collaborations, and regional EPs. The AURA Artist Discography Engine establishes a deep multi-page harvesting architecture that queries up to 4 paginated batches ($30 \times 4 = 120$ releases per artist) from JioSaavn alongside up to 60 releases from Apple iTunes, consolidating and categorizing an artist's complete lifetime discography.

---

## 2. Deep Multi-Page Pagination Architecture

The discography engine executes an iterative harvest until all available pages are exhausted or the safety threshold is reached:

```mermaid
sequenceDiagram
    participant UI as ArtistView.tsx
    participant Engine as ArtistDiscographyService
    participant Saavn as JioSaavn API
    participant Apple as Apple iTunes API

    UI->>Engine: getCompleteDiscography(artistId, artistName)
    loop Page 1 to 4 (p=1..4, n=30)
        Engine->>Saavn: search.getAlbumResults(q, n=30, p)
        Saavn-->>Engine: 30 releases JSON
    end
    Engine->>Apple: lookup/search(term=cleanArtist, entity=album, limit=60)
    Apple-->>Engine: Up to 60 albums with high-res art
    Engine->>Engine: Canonical Deduplication (Title + Year)
    Engine->>Engine: Categorize (Albums, Singles, EPs, Soundtracks, Compilations)
    Engine->>Engine: Compute Completeness & Confidence Score
    Engine-->>UI: ArtistDiscographyReport
```

### Safety and Pagination Parameters:
- **JioSaavn Batch Size:** $n = 30$ per page.
- **Max Saavn Pages:** 4 pages (up to 120 releases per artist).
- **Apple iTunes Batch Size:** 60 releases per lookup.
- **Provider Redundancy:** If one provider times out or returns HTTP 429, the engine continues processing with the active provider and notes the degraded coverage.

---

## 3. Release Type Classification Taxonomy

Every release harvested is classified using deterministic semantic rules into distinct discography tabs:

| Classification | Detection Criteria | Typical Use Case |
|---|---|---|
| **Studio Albums** | Track count $\ge 5$, no soundtrack or compilation keywords | Independent studio albums (e.g., *Starboy*, *Moosetape*) |
| **Film Soundtracks** | Keywords: `soundtrack`, `original motion picture`, `ost`, `from "`, `score`, `theme` | South Indian & Bollywood OSTs (e.g., *Jailer*, *Leo*, *Animal*) |
| **Singles** | Track count $\le 2$ or keywords: `- single`, `(single)` | Non-album singles (e.g., *Arabic Kuthu*, *Chaleya*) |
| **EPs** | Track count $3-4$ or keyword: `ep` | Short-format extended plays |
| **Compilations & Other** | Keywords: `compilation`, `greatest hits`, `best of`, `remix` | Retrospectives and remixes |
| **Featured Appearances** | Artist appears in contributing token list but not as primary | Vocal and producer features across peer albums |

---

## 4. Sorting & Multi-Dimensional Navigation

`ArtistView.tsx` provides 4 native sort orders across all release buckets:
1. **Latest First (`latest`):** Sorts by release year descending ($\text{year}_{b} - \text{year}_{a}$).
2. **Oldest First (`oldest`):** Chronological discovery of an artist's earliest catalogue.
3. **Popularity / Track Count (`popular`):** Sorts by track density and provider prominence.
4. **Alphabetical (`alphabetical`):** Lexicographical title sorting.

---

## 5. Completeness Transparency & Audit Metrics

AURA adheres to strict integrity principles: it never claims a discography is complete without empirical evidence.

The `ArtistDiscographyReport` exposes live transparency metrics:
- **`total_releases_indexed`:** Exact count of deduplicated releases retrieved.
- **`is_fully_synced`:** Boolean indicating whether all query passes completed successfully.
- **`provider_coverage`:** Array of verified sources (`['JioSaavn', 'iTunes']`).
- **`confidence`:** Real number between $0.40$ and $1.00$ calculated from verified page depth:
  $$\text{Confidence} = \min(1.0, 0.40 + 0.15 \times \text{pagesRetrieved})$$

This transparency is displayed prominently on the physical device in `ArtistView.tsx` as a verified audit badge.
