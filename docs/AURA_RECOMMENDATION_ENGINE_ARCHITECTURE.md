# AURA Mobile — Recommendation Engine Architecture (v2.0)

## 1. Executive Summary

AURA Mobile's Real-Time Personalized Music Recommendation Engine is a data-driven, privacy-preserving music discovery and ranking system. Designed specifically for audio enthusiasts and listeners across diverse regional and international genres, the engine continuously learns from genuine user interactions without relying on mock data, fabricated preferences, or generic trending static lists.

The engine operates on a local-first, dual-tier persistence model:
- **Local Persistence & Queue**: Durable storage via IndexedDB in the web layer and SQLite (`ListeningEvent`, `UserTasteProfile`, `RecommendationFeedback` tables in `dev.db`) on the native Android bridge.
- **Cloud Persistence & Cross-Device Sync**: Supabase PostgreSQL with strict Row Level Security (`auth.uid() = user_id`) and authenticated endpoints.
- **Dual-Stage Retrieval Pipeline**: Separates candidate retrieval from multi-objective hybrid ranking with dynamic weight renormalization and Shannon Entropy diversity enforcement.

---

## 2. High-Level System Architecture

```mermaid
graph TD
    subgraph Playback & UI Surfaces
        M3[AndroidX Media3 ExoPlayer] -->|Position, Duration, Milestones| ES[RecommendationEventsService]
        UI[HomeView / Song Radio / Daily Mix] -->|Clicks, Likes, Dismissals| ES
    end

    subgraph Event Processing & Persistence
        ES -->|Idempotent Event Stream| UT[UserTasteProfileService]
        ES -->|Impression / Selection Tracking| EV[RecommendationEvaluationService]
        ES -->|Offline Queue| IDB[(IndexedDB / SQLite)]
        ES -->|Opportunistic Sync| SUPA[(Supabase PostgreSQL RLS)]
    end

    subgraph Intelligence Core
        UT -->|3-Tier Profile: Long, Short, Session| HY[HybridRecommendationService]
        TI[TrackIntelligenceService] -->|Canonical Resolution & Verified Features| HY
    end

    subgraph Candidate Retrieval & Ranking
        CAT[(Local Library + Catalog Providers)] -->|Raw Candidate Pool| HY
        HY -->|Content + Collab + Affinity + Discovery| RANK[Multi-Objective Scoring]
        RANK -->|Dynamic Weight Renormalization| DIVERSE[Diversity Re-Ranking: Max 2/Artist, 40% Monoculture]
        DIVERSE -->|Reason Codes & Scores| REC_EXP[6 Dedicated Surfaces]
    end

    REC_EXP -->|Interactive Feeds| UI
```

---

## 3. Core Engine Components

| Component | File Path | Primary Responsibility |
|---|---|---|
| **Type Contracts** | `android/src/types/recommendationEngine.types.ts` | Complete TypeScript data contracts for 16 events, 3-tier profiles, canonical track features, candidate scoring, and evaluation metrics. |
| **Event Collector** | `android/src/services/recommendationEvents.service.ts` | Central event broker capturing real playback milestones (15s, 30s, >=80%), duration-aware skips (<10s vs >=10s), replays, likes, and dismissals with idempotent UUID generation. |
| **Taste Profile Engine** | `android/src/services/userTasteProfile.service.ts` | Manages 3 distinct preference tiers: Long-Term (30-day half-life), Short-Term (7-day half-life), and Ephemeral Session Intent with exponential decay. |
| **Track Intelligence** | `android/src/services/trackIntelligence.service.ts` | Resolves canonical track identities across provider boundaries (JioSaavn, iTunes, Local) with duration quantization tolerance (3s); extracts verified features without mock fabrication. |
| **Hybrid Ranker** | `android/src/services/hybridRecommendation.service.ts` | Dual-stage pipeline executing content-based similarity, artist/genre affinity, discovery balancing, dynamic weight renormalization, and Shannon entropy diversity re-ranking. |
| **Telemetry & Evaluation** | `android/src/services/recommendationEvaluation.service.ts` | Tracks impressions, CTR, play-through rate (>=30s), completion rate (>=80%), early skip rate (<10s), catalogue coverage, and lift over popularity baseline. |
| **Zustand State Store** | `android/src/stores/useRecommendationStore.ts` | Debounced reactive state management connecting UI components to hybrid sections and listening telemetry. |
| **Embedded Micro-Server** | `android/android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java` | Local HTTP/1.1 REST endpoints (`/api/v1/recommendations/*`) with loopback token security. |
| **Native SQLite Helper** | `android/android/app/src/main/java/com/aura/app/AuraDatabaseHelper.java` | Native SQLite schema for offline event queuing and taste profile snapshots. |
| **Supabase Cloud Schema** | `supabase/migrations/20261030000001_recommendation_system.sql` | Cloud persistence layer with Row Level Security isolating user listening histories. |

---

## 4. Architectural Invariants

1. **Zero Fabrication**: When tempo, genre, or acoustic features are unavailable, fields remain `undefined` with confidence `0.0`. Missing values are never mocked or invented.
2. **Audio Engine Independence**: The recommendation engine runs strictly asynchronously and never interrupts or delays the currently playing Media3 ExoPlayer stream.
3. **Canonical Separation**: A track's identity for recommendation resolution (`canon_${normTitle}__${normArtist}_b${durBucket}`) is cleanly separated from its playable stream URL resolved by `streamResolver.service.ts`.
4. **Idempotence**: Every listening event is assigned a deterministic hash-bucketed UUID (`evt_${hash}_${timestamp}`) preventing duplicate processing across React and native callbacks.
5. **Multi-Account Isolation**: All taste profiles and events are keyed strictly by user ID or guest UUID; cross-user data leakage is barred by database RLS and SQLite queries.
