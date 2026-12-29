# AURA Mobile — User Taste Profile Design

## 1. Multi-Tier Taste Architecture

AURA's preference engine separates user musical taste into three distinct layers to distinguish fleeting listening sessions from permanent taste foundations.

```
+-------------------------------------------------------------------+
|                     3-TIER USER TASTE PROFILE                     |
+-------------------------------------------------------------------+
|  1. LONG-TERM TASTE (Half-Life: 30 Days)                          |
|     - Persistent artist affinities, core genres, language roots   |
|     - Built from repeated listens, completions, likes, playlists  |
|     - Resilient: Single skips attenuate < 10% of accrued affinity |
+-------------------------------------------------------------------+
|  2. SHORT-TERM TASTE (Half-Life: 7 Days)                          |
|     - Fast adaptation to recent obsessions & weekly trends        |
|     - Responsive to recent likes, searches, and repeated skips    |
|     - Drives dynamic shifts in Home feed and Made for You         |
+-------------------------------------------------------------------+
|  3. SESSION INTENT (Ephemeral Context)                            |
|     - Active queue context (Radio, Album, Playlist, Single)       |
|     - Recent 12 tracks buffer                                     |
|     - Immediate mood, tempo, and genre direction                  |
+-------------------------------------------------------------------+
```

---

## 2. Exponential Recency Decay Formulation

Taste scores do not remain static. Every interaction is time-attenuated using standard exponential half-life decay:

$$\text{decayed\_score} = \text{raw\_score} \times 0.5^{\frac{\Delta t}{T_{1/2}}}$$

Where:
- $\Delta t$ = Elapsed time in days since last interaction: $\frac{t_{\text{now}} - t_{\text{last}}}{86,400,000\text{ ms}}$
- $T_{1/2}$ = Half-life window:
  - **30 days** for Long-Term layer
  - **7 days** for Short-Term layer

### Affinity Normalization

To convert unbounded event sum totals into a normalized affinity metric in the range $[0.0, 1.0]$, AURA applies sigmoid-like saturation:

$$\text{Norm}_{\text{long\_term}} = \frac{S_{\text{lt}}}{S_{\text{lt}} + 5.0}, \quad \text{Norm}_{\text{short\_term}} = \frac{S_{\text{st}}}{S_{\text{st}} + 3.0}$$

Overall artist affinity is computed as a weighted balance:

$$\text{Affinity}_{\text{overall}} = 0.60 \times \text{Norm}_{\text{long\_term}} + 0.40 \times \text{Norm}_{\text{short\_term}}$$

---

## 3. Contributing Artist Extraction

When a track contains multiple artists (e.g. *"Anirudh Ravichander, Super Subu feat. Jonita Gandhi"*):
1. `TrackIntelligenceService.extractArtists` parses the token string using standard delimiters (`feat.`, `ft.`, `&`, `with`, `,`).
2. Every contributing artist receives fractional credit, ensuring that searches, likes, and completions reinforce all participating artists rather than solely the first credited name.

---

## 4. Multi-Account Isolation & Data Security

1. **Guest Mode**: Defaults to `user_id = 'guest-local-user'` persisted strictly inside IndexedDB / SQLite `dev.db`.
2. **Authenticated Mode**: Automatically adopts authenticated Supabase `user.id`.
3. **Logout / Account Switch**: Cleans active in-memory session and switches database queries. Cross-account data pollution is barred at both the client store and PostgreSQL RLS levels.
