# AURA MOBILE — HYBRID RECOMMENDATION ARCHITECTURE

**Document Reference:** `AURA_RECOMMENDATION_ARCHITECTURE.md`  
**Classification:** Machine Learning & Discovery Engine Specification  
**Inspiration:** Commercial Recommendation Systems of Spotify (Bandits & Collaborative Filtering) & JioSaavn (Language & Regional Clustering)  
**Execution Context:** Client-Side Hybrid Pipeline with Embedded SQLite Signals  

---

## 1. TWO-STAGE RECOMMENDATION ARCHITECTURE

```mermaid
flowchart TD
    UserSignals["User Signals (Likes, History, Skips, Replays)"]
    
    subgraph STAGE_1["STAGE 1: Candidate Generation (High Recall ~200 Tracks)"]
        SeedGen["Seed Extraction (Top Artists, Recent Tracks, Preferred Languages)"]
        LocalPool["Local Device Library Pool"]
        RegionalPool["Regional Top Charts (JioSaavn v4 API)"]
        SimilarPool["Similar Artist & Track Radio Vectors"]
    end

    UserSignals --> SeedGen
    SeedGen --> LocalPool
    SeedGen --> RegionalPool
    SeedGen --> SimilarPool

    LocalPool --> CandidateAggregator["Candidate Aggregator & Deduplicator"]
    RegionalPool --> CandidateAggregator
    SimilarPool --> CandidateAggregator

    subgraph STAGE_2["STAGE 2: Multi-Factor Scoring & Ranking (High Precision)"]
        Scorer["Heuristic Scoring Engine"]
        Affinity["Decayed Artist/Genre Affinity Score"]
        Repetition["Repetition Penalty (Avoid tracks heard in last 7 days)"]
        Diversity["Diversity Filter (Max 2 tracks per artist per shelf)"]
        Novelty["Novelty Bonus for Unheard Tracks"]
    end

    CandidateAggregator --> Scorer
    Scorer --> Affinity
    Scorer --> Repetition
    Scorer --> Diversity
    Scorer --> Novelty

    Diversity --> ShelfAssembler["Deterministic Shelf Assembler"]
    
    subgraph SHELVES["Personalized Recommendation Shelves"]
        DailyMix["AURA Daily Mixes (1 - 4)"]
        Discover["AURA Discover Weekly"]
        Because["Because You Listen To..."]
        Trending["Trending in Your Language"]
        Radio["Infinite Song / Artist Radio"]
    end

    ShelfAssembler --> SHELVES
```

---

## 2. STAGE 1: CANDIDATE GENERATION

Candidates are retrieved from five distinct candidate sources:
1. **Recent Affinity Cluster:** Tracks sharing genre, language, or BPM with songs completed in the last 72 hours.
2. **Collaborator & Similar Artist Network:** Artists frequently collaborating with user's top 5 followed artists.
3. **Regional Trending Stream:** Live trending tracks from JioSaavn filtered by user's preferred listening languages (`Tamil`, `Hindi`, `Telugu`, `English`, `Punjabi`, `Malayalam`).
4. **Local Device Scan Pool:** Master tracks found on device storage.
5. **Fresh Releases:** New releases from followed artists via Release Radar.

---

## 3. STAGE 2: MULTI-FACTOR SCORING FORMULA

Each candidate track $t$ is assigned a score $S(t)$:

$$S(t) = W_{\text{affinity}} \cdot A(t) + W_{\text{similarity}} \cdot C(t) + W_{\text{novelty}} \cdot N(t) - R_{\text{penalty}}(t)$$

Where:
- **$A(t)$ (Affinity Score):** Sum of user's interaction weights for the track's artist and genre, decayed exponentially:
  $$A(t) = \sum e^{-\lambda \cdot \Delta d}$$
  where $\Delta d$ is the age in days since the last interaction and $\lambda = 0.05$ (half-life $\approx 14$ days).
- **$C(t)$ (Content Similarity):** Jaccard similarity across genre tags and audio profile mood descriptors (`energetic`, `acoustic`, `chill`, `dark`).
- **$N(t)$ (Novelty Bonus):** $+15$ points if the user has never heard the track before, encouraging discovery.
- **$R_{\text{penalty}}(t)$ (Repetition Penalty):**
  - Heard within last 24 hours: $-100$ points (strict exclusion).
  - Heard within last 7 days: $-40$ points.
  - Skipped within 15 seconds: $-60$ points.

### 3.1 Diversity & Anti-Monoculture Filters
- **Artist Cap:** No artist may appear more than 2 times in any individual shelf (e.g., Daily Mix), preventing single-artist domination.
- **Language Balance:** Respects the user's explicit language weightings (e.g. 60% Tamil, 40% English).

---

## 4. COLD-START USERS (ZERO FABRICATION)

When a new user launches AURA:
1. **Never Invent History:** The system never creates artificial listening records.
2. **Onboarding Seeds:** The user is invited to select 3 preferred languages and 3 starter artists.
3. **Editorial / Regional Defaults:** Shelves populate with verified regional top tracks and curated genre starter packs.
4. **Instant Adaptation:** The moment the user plays their first song to completion, affinity weights update in real time, and the next app launch features personalized shelves.

---

## 5. THE 14 INDEPENDENT RECOMMENDATION SHELVES

1. **Made For You:** Primary personalized blend based on high-affinity artists.
2. **AURA Daily Mix (1-4):** Four distinct mood/genre clusters (e.g., Acoustic/Soul, High-Energy EDM, Regional Cinema Hits, Focus Instrumental).
3. **AURA Discover:** Unheard songs with high predicted affinity.
4. **Trending Worldwide:** Global hits.
5. **Trending India:** National top chart from JioSaavn.
6. **Rising Tracks:** Songs experiencing sudden play-count spikes.
7. **New Releases:** Fresh studio releases within the last 30 days.
8. **Because You Listen To [Artist]:** Contextual shelf seeded from the user's most played artist of the week.
9. **Hidden Gems:** Low-play-count tracks with high completion rates.
10. **Your Favourite Artists:** Top tracks from followed artists.
11. **Throwback Mix:** Tracks the user played frequently >3 months ago but has not played recently.
12. **Popular in [User's Primary Language]:** Pure language-scoped chart.
13. **Album Discovery:** Complete studio albums matching user taste.
14. **Song Radio:** Infinite real-time stream seeded from the active track.
