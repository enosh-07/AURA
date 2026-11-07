# AURA Multi-Section Recommendation Feed Architecture Report

**Document Status:** Production Reference  
**Scope:** Multi-Objective Feed Assembly, Substantial Candidate Pools, Dynamic Category Grouping & Horizontal Pagination  
**Implementation:** `android/src/services/recommendationFeed.service.ts`  
**State Store:** `android/src/stores/useRecommendationStore.ts`  
**UI View:** `android/src/components/views/HomeView.tsx`  

---

## 1. Executive Summary

Previous recommendation implementations failed the product requirement because they restricted the user's home screen to a tiny, static list of 2–3 songs. A modern, engaging streaming experience—comparable to Spotify, Apple Music, YouTube Music, and JioSaavn—requires an expandable discovery feed containing dozens of independently generated sections, each sourced from substantial candidate pools ($\ge 15–25$ tracks per section) with native pagination and category grouping.

---

## 2. Five Independent Recommendation Groups

The AURA Home Discovery feed organizes recommendation experiences into 5 core groups:

```mermaid
graph TD
    Root[AURA Home Discovery Feed]
    Root --> G1[1. Personalized Music]
    Root --> G2[2. Music Discovery]
    Root --> G3[3. Global & Regional Trends]
    Root --> G4[4. Release Discovery]
    Root --> G5[5. Classic & Catalogue]

    G1 --> S1[Made for You]
    G1 --> S2[Daily Mixes 1 & 2]
    G1 --> S3[Because You Listen To]
    G1 --> S4[Popular Among Your Taste]

    G2 --> S5[Discover Weekly]
    G2 --> S6[Discover New Artists]
    G2 --> S7[Hidden Gems]

    G3 --> S8[Trending in India]
    G3 --> S9[Fast Rising 24h]
    G3 --> S10[Trending in Telugu]
    G3 --> S11[Trending in Tamil]
    G3 --> S12[Trending Worldwide]

    G4 --> S13[Latest Releases 2024-2025]
    G4 --> S14[Release Radar]

    G5 --> S15[All-Time Classics]
```

---

## 3. Section Specifications & Candidate Retrieval

Every section in the feed is independently generated, ranked, and paginated:

| Section ID | Group | Title | Subtitle | Candidate Source | Target Pool Size |
|---|---|---|---|---|---|
| `sec_made_for_you` | Personalized | **Made for You** | Curated from your acoustic & artist preferences | Hybrid Multi-Objective Ranker | 25 tracks |
| `sec_daily_mix_1` | Personalized | **Daily Mix 1** | Featuring top artist & stylistic peers | Artist Affinity Cluster | 20 tracks |
| `sec_because_you_listen` | Personalized | **Because You Listen To** | Connected peer artists via Relationship Graph | Graph Neighbors | 20 tracks |
| `sec_popular_taste` | Personalized | **Popular Among Your Taste** | Anthems matching top genres | Genre $\cap$ Trend Ranker | 20 tracks |
| `sec_discover_weekly` | Discovery | **Discover Weekly** | Unplayed candidate tracks matching profile | Anti-Monoculture Filter | 20 tracks |
| `sec_discover_new_artists`| Discovery | **Discover New Artists** | Contemporary artists beyond current library | Graph Exploration | 20 tracks |
| `sec_hidden_gems` | Discovery | **Hidden Gems** | Deep catalogue cuts (> 180s duration) | Deep-Cut Heuristic | 20 tracks |
| `sec_trend_india` | Trends | **Trending in India** | National top chart rankings | Verified India Charts | 20 tracks |
| `sec_fast_rising` | Trends | **Fast Rising** | Rapid play surge over 24h | Time-Series Velocity | 20 tracks |
| `sec_trend_telugu` | Trends | **Trending in Telugu** | Tollywood chart toppers | Telugu Regional Market | 20 tracks |
| `sec_trend_tamil` | Trends | **Trending in Tamil** | Kollywood viral sensations | Tamil Regional Market | 20 tracks |
| `sec_trend_worldwide` | Trends | **Trending Worldwide** | Global Billboard streaming anthems | Billboard / Global Chart | 20 tracks |
| `sec_latest_releases` | Releases | **Latest Releases** | Brand-new singles and albums out now | Release Chronology ($\ge 2024$) | 20 tracks |
| `sec_all_time_classics`| Classics | **All-Time Classics** | Timeless masterpieces from legendary composers | Historical Longevity ($< 2020$) | 20 tracks |

---

## 4. UI Rendering & Incremental Loading

### Horizontal Scrolling & Card Layout:
- Sections render an initial horizontal row of 15–20 high-fidelity cards.
- Each card displays high-resolution artwork, title, primary artist, verified badges, and interactive Play/Pause overlays.
- A "Play All" button at the header allows immediate queued playback of the complete section.

### On-Demand Pagination (`loadMoreSectionTracks`):
- Each section maintains an internal candidate pool of up to 40+ tracks.
- When the user scrolls to the end of a section, a dedicated **Load More** card fetches the next page ($n = 18$) incrementally without reloading the entire feed.

### Filter Switcher Pills:
Users can toggle between `All Discovery`, `For You`, `Charts & Trends`, `Explore & Deep Cuts`, `New Drops`, and `Classics` with zero layout shift.
