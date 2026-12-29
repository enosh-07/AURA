# AURA Mobile — Listening Event Data Model

## 1. Overview

The foundation of AURA's personalized recommendation engine is the collection of authentic, duration-aware user interactions. Every meaningful action generates an immutable, structured event that conforms to a rigorous data contract.

---

## 2. The 16 Structured Event Types

| Event Type | Category | Signal Nature | Default Delta Weight | Description |
|---|---|---|---|---|
| `PLAY_STARTED` | Playback | Implicit Positive | +0.15 | Emitted strictly when ExoPlayer begins rendering media frames. |
| `PLAY_PROGRESS` | Playback | Implicit Engagement | +0.35 (at 30s) | Periodic milestones at 15s, 30s, and 50% track duration. |
| `PLAY_COMPLETED` | Playback | Strong Positive | +1.00 | Emitted when player reaches >=80% of actual duration or natural completion. |
| `SONG_SKIPPED` | Playback | Negative / Neutral | -0.25 (<10s) / -0.08 (>=10s) | Duration-aware skip detection separating preview skips from partial listens. |
| `SONG_REPLAYED` | Playback | Very Strong Positive | +1.30 | User immediately restarts or loops the track upon completion. |
| `SONG_LIKED` | Library | Explicit Positive | +1.50 | User taps heart / favorite icon in full player, mini player, or list. |
| `SONG_UNLIKED` | Library | Explicit Negative | -0.70 | User removes track from favorites. |
| `ADDED_TO_PLAYLIST` | Curation | Explicit Positive | +1.40 | User organizes track into an active custom playlist. |
| `REMOVED_FROM_PLAYLIST` | Curation | Explicit Negative | -0.40 | User deletes track from a custom playlist. |
| `SEARCHED_TRACK` | Intent | Active Search | +0.50 | User executes a query explicitly matching a track title. |
| `SEARCHED_ARTIST` | Intent | Active Search | +0.75 | User searches for a composer or artist discography. |
| `ALBUM_PLAYED` | Immersion | Explicit Positive | +0.90 | User plays full album release context. |
| `ARTIST_PLAYED` | Immersion | Explicit Positive | +0.90 | User initiates discography or top tracks playback from Artist view. |
| `RECOMMENDATION_SHOWN` | Impression | Neutral Baseline | 0.00 | Surface card displayed in viewport (used for CTR denominator). |
| `RECOMMENDATION_SELECTED` | Feedback | Positive Feedback | +0.80 | Listener clicks recommended track card or row. |
| `RECOMMENDATION_DISMISSED` | Feedback | Negative Feedback | -0.40 | Listener dismisses recommendation (initiates suppression window). |

---

## 3. Data Contract Specification

Every event emitted across the application adheres to the following interface:

```typescript
export interface StructuredListeningEvent {
  event_id: string; // Idempotent UUID: evt_{hash}_{timestamp}
  user_id: string; // Authenticated user ID or 'guest-local-user'
  track_id?: string; // Provider-specific ID (e.g. saavn_123, local_456)
  canonical_track_id?: string; // canon_{title}__{artist}_{bucket}
  event_type: RecommendationEventType;
  timestamp_utc: string; // ISO 8601 UTC
  playback_session_id: string; // Session UUID
  playback_position_ms?: number; // Accurate position in milliseconds
  track_duration_ms?: number; // Total duration in milliseconds
  completion_percentage?: number; // 0.0 - 100.0
  source_surface: RecommendationSurface | 'player' | 'search' | 'library' | 'album' | 'artist' | 'playlist';
  recommendation_id?: string; // Linked impression ID if chosen from recommendations
  provider_id?: string; // 'local' | 'jiosaavn' | 'itunes' | 'aura'
  metadata_version: number; // Currently version 1
  metadata?: {
    title?: string;
    artist?: string;
    artistId?: string;
    album?: string;
    albumId?: string;
    genre?: string;
    language?: string;
    bpm?: number;
    mood?: string;
    isIntentionalSkip?: boolean;
    reason?: string;
  };
}
```

---

## 4. Duration-Aware Thresholds & Engagement Invariants

- **Under 10 Seconds**: Treated as an *early preview skip*. The user was testing the track or browsing. Attenuates score cautiously (-0.25 in short term, -0.10 in long term). Never erases an established favorite.
- **10 to 30 Seconds**: Treated as *partial engagement*. Mild skip penalty (-0.08).
- **30 Seconds or More**: Validates *meaningful listening session*. Recorded as a positive engagement milestone.
- **80% or Greater**: Counts as a genuine *track completion*. Triggers +1.0 affinity boost across artist, genre, and language dimensions.
- **Idempotency Window**: Identical events emitted within a 250ms window are deduped using deterministic hash buckets to prevent race conditions between React state and Android native Media3 callbacks.
