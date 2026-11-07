# AURA Mobile — Hybrid Recommendation Implementation

## 1. Dual-Stage Recommendation Pipeline

AURA implements an enterprise dual-stage recommendation architecture:

```
+-------------------------------------------------------------------------+
|                  STAGE 1: MULTI-CHANNEL CANDIDATE RETRIEVAL             |
+-------------------------------------------------------------------------+
|  - Channel A: Artist Affinity (Frequent & Followed Composers)           |
|  - Channel B: Content Similarity (Genre, Language, Verified Tempo)      |
|  - Channel C: Catalog Discovery (Regional Hits, New Releases)           |
|  - Channel D: Active Context (Radio Seed Track, Session Intent)         |
|  * Output: 50-100 Deduplicated Candidates (Canonical Track IDs)         |
+-------------------------------------------------------------------------+
                                    |
                                    v
+-------------------------------------------------------------------------+
|                  STAGE 2: MULTI-OBJECTIVE HYBRID RANKING                |
+-------------------------------------------------------------------------+
|  1. Multi-factor Scoring with Dynamic Weight Renormalization            |
|  2. Suppression Window Enforcement (Skipped/Dismissed Penalty)          |
|  3. Shannon Entropy Diversity Re-Ranking (Max 2/Artist, 40% Monoculture)|
|  4. Natural Evidence Explanation Synthesis (Reason Codes)               |
|  * Output: Top 12-20 Ranked Candidates Per Surface                     |
+-------------------------------------------------------------------------+
```

---

## 2. Configurable Hybrid Scoring Formula

The baseline score for each candidate $c$ is evaluated as:

$$\begin{aligned}
\text{Score}(c) = &\; w_{\text{content}} \cdot \text{Sim}_{\text{content}}(c) \\
&+ w_{\text{collab}} \cdot \text{Score}_{\text{collab}}(c) \\
&+ w_{\text{artist}} \cdot \text{Affinity}_{\text{artist}}(c) \\
&+ w_{\text{genre}} \cdot \text{Affinity}_{\text{genre}}(c) \\
&+ w_{\text{session}} \cdot \text{Relevance}_{\text{session}}(c) \\
&+ w_{\text{discovery}} \cdot \text{Score}_{\text{discovery}}(c) \\
&+ w_{\text{freshness}} \cdot \text{Score}_{\text{freshness}}(c) \\
&- \text{Penalty}_{\text{suppression}}(c)
\end{aligned}$$

### Dynamic Weight Renormalization

When certain signals are absent (e.g. unverified acoustic tempo, sparse collaborative matrix):

$$w'_i = \frac{w_i}{\sum_{k \in \text{Active}} w_k}$$

This ensures that the final score strictly remains within the normalized range $[0.0, 1.0]$ without artificially dragging scores down to zero due to missing metadata.

---

## 3. Diversity Re-Ranking & Anti-Monoculture

To prevent user fatigue and repetitive recommendations:
- **Max Artist Cap**: No single primary artist can occupy more than 2 tracks in any generated mix.
- **Genre Anti-Monoculture**: No single genre can exceed 40% of tracks once a section contains 4 or more candidates.
- **Shannon Entropy**: Measures diversity of artist exposure across recommendations:
  $$H = -\sum_{i=1}^N p_i \log_2(p_i)$$
  Ensures the feed maintains rich, exploratory breadth.

---

## 4. 6 Dedicated Recommendation Experiences

1. **Made for You (`home_made_for_you`)**: Long-term personalization weighted by persistent artist and genre preferences.
2. **Discover Weekly (`home_discover_weekly`)**: Dedicated exploration surface that prioritizes unfamiliar artists (affinity < 0.20) matching the listener's favorite genre styles.
3. **Daily Mixes (`home_daily_mix`)**: Cluster-based playlists grouping favorite genres (e.g. Energy, Chill, Romantic, Regional).
4. **Song Radio (`song_radio`)**: Continuous acoustic discovery stream anchored to a seed track using verified acoustic similarity and artist proximity.
5. **Release Radar (`home_release_radar`)**: Verified drops and recent singles (2023+) from followed and frequently played artists.
6. **Mood Flow (`home_mood_mix`)**: Listening context playlists aligned to acoustic rhythm (Chill, Energy, Focus, Romantic).

---

## 5. Machine-Readable Reason Codes

Every candidate displays natural explanations supported by verifiable listener evidence:

| Reason Code | Display Format |
|---|---|
| `RELATED_TO_FAVOURITE_ARTIST` | "Because you listen to Anirudh Ravichander" |
| `SIMILAR_TO_FAVOURITE_TRACK` | "Because you played 'Midnight City'" |
| `MATCHES_PREFERRED_GENRE` | "Based on your interest in Synthwave" |
| `POPULAR_DISCOVERY_CANDIDATE` | "New discovery picked for your taste profile" |
| `NEW_RELEASE_FROM_FAVOURITE_ARTIST` | "New release from A.R. Rahman" |
| `MATCHES_LISTENING_PATTERN` | "Recommended for you" |
