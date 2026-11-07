# AURA Global & Regional Music Trend Intelligence Report

**Document Status:** Production Reference  
**Scope:** Regional Market Partitioning, Real-Time Velocity Modeling, Multi-Factor Scoring & Privacy-Preserving Telemetry  
**Implementation:** `android/src/services/musicTrendIntelligence.service.ts`  
**Data Contracts:** `android/src/types/musicDiscovery.types.ts`  

---

## 1. Executive Summary

Popularity in modern music streaming is neither static nor globally homogeneous. Music that tops the charts in Hyderabad or Chennai (Telugu and Tamil soundtracks) differs vastly from Punjabi urban hits in Chandigarh or Billboard Hot 100 anthems in the United States. Furthermore, simple total play counts reward older tracks while hiding breakout hits with exponential velocity.

The AURA Global and Regional Trend Intelligence engine partitions music trends into 9 geographic and linguistic markets, evaluates 5 distinct trend categories using multi-objective scoring, and continuously models real-time play velocity while preserving listener privacy through minimum cohort thresholds.

---

## 2. Nine Regional & Global Market Views

AURA models 9 dedicated streaming markets:

```mermaid
graph TD
    A[Trend Intelligence Engine] --> B[Worldwide International]
    A --> C[National India]
    A --> D[Regional Indian Markets]
    
    D --> D1[Telugu / Tollywood]
    D --> D2[Tamil / Kollywood]
    D --> D3[Hindi / Bollywood]
    D --> D4[Malayalam / Mollywood]
    D --> D5[Kannada / Sandalwood]
    D --> D6[Punjabi Urban]
    D --> D7[English Global Billboard]
```

Each market is backed by distinct search anchors, language tags, and verification parameters to prevent cross-language pollution in regional discovery.

---

## 3. Five Distinct Trend Categories

Rather than a single monolithic "Trending" list, AURA classifies trends into 5 distinct behavioral categories:

| Category | Definition | Ranking Mechanics |
|---|---|---|
| **Trending Now** | Tracks currently holding top market positions | $\text{score} = \text{trend\_score}$ descending |
| **Fast Rising** | Tracks with maximum play velocity growth over 24h | $\text{velocity\_24h}$ descending, secondary $\text{trend\_score}$ |
| **Viral Right Now** | Sudden engagement surges compared to past baseline | $(\text{growth\_rate} \times \text{trend\_score})$ descending |
| **Emerging Tracks** | Tracks released in 2024–2025 gaining rapid traction | Freshness filter ($\text{year} \ge 2024$), sorted by $\text{trend\_score}$ |
| **All-Time Popular** | Sustained long-term evergreen masterworks | Historical longevity filter ($\text{year} < 2023$) |

---

## 4. Multi-Factor Trend Scoring Model

AURA calculates a normalized composite trend score $S \in [0.05, 1.00]$:

$$S = 0.30 \times C_{\text{chart}} + 0.25 \times G_{\text{growth}} + 0.25 \times A_{\text{aura}} + 0.20 \times F_{\text{freshness}}$$

### Component Normalization:
1. **Chart Component ($C_{\text{chart}}$):**
   $$C_{\text{chart}} = \max\left(0.2, 1.0 - \frac{\text{rank} - 1}{\max(N, 20)}\right)$$
2. **Growth Velocity Component ($G_{\text{growth}}$):**
   $$G_{\text{growth}} = \min\left(1.0, \max\left(0.0, \frac{\text{velocity}_{24\text{h}} - 1.0}{3.0} + 0.3\right)\right)$$
3. **AURA User Engagement ($A_{\text{aura}}$):**
   $$A_{\text{aura}} = \min\left(1.0, \frac{\log_{10}(1 + \text{qualifiedPlays})}{2.0}\right)$$
4. **Freshness Boost ($F_{\text{freshness}}$):**
   $$F_{\text{freshness}} = \begin{cases} 0.9 & \text{if release year} \ge 2024 \\ 0.5 & \text{otherwise} \end{cases}$$

---

## 5. Real-Time AURA Telemetry & Privacy Preservation

AURA aggregates genuine user listening interactions through `listeningEventService`:

- **Qualified Play:** A play that reached at least 30 seconds of continuous playback.
- **Track Completion:** A playback event reaching $\ge 80\%$ duration.
- **Velocity Calculation:**
  $$\text{Velocity}_{24\text{h}} = \frac{\text{Plays in Last 24 Hours}}{\max(\text{Plays in Previous 24–48 Hours}, 1)}$$

### Privacy Protection (Minimum Cohort Size = 5):
To prevent de-anonymization of individual users in niche regional languages or small listening circles, AURA strictly enforces a minimum cohort threshold of 5 listeners before exposing AURA-observed stream counts. If qualified listeners $< 5$, the engine labels the data source as `verified_chart` and suppresses individual count exposure.
