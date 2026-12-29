# AURA MOBILE — LISTENING EVENT & ANALYTICS ARCHITECTURE

**Document Reference:** `AURA_EVENT_ANALYTICS_DESIGN.md`  
**Classification:** Telemetry, Analytics & Data Pipeline Specification  
**Compliance Target:** Privacy-by-Design & Industrial Event Streaming Standards  
**Subsystems:** `listeningEvent.service.ts`, `recommendationEvents.service.ts`, SQLite `ListeningEvent` Table  

---

## 1. EVENT TAXONOMY & LIFECYCLE

```mermaid
flowchart LR
    PlayerEvent["Player / UI Action"] --> Deduplicator["Deduplication Filter (1000ms Window)"]
    Deduplicator --> Normalizer["Event Normalizer & Context Enricher"]
    Normalizer --> LocalQueue["Durable Local Event Queue (SQLite dev.db & IDB)"]
    LocalQueue --> Batcher["Background Batch Worker"]
    Batcher --> RemoteSink["Supabase Telemetry Sink (Idempotent UUID)"]
    LocalQueue --> ProfileEngine["Local Taste Profile Engine (Real-Time Weight Updates)"]
```

---

## 2. STANDARD EVENT PAYLOAD SCHEMAS

Every telemetry event conforms to the `ListeningEvent` interface:

```typescript
export type ListeningEventType =
  | 'track_started'
  | 'playback_progress'
  | 'track_completed'
  | 'track_skipped'
  | 'track_replayed'
  | 'track_liked'
  | 'track_unliked'
  | 'playlist_created'
  | 'playlist_updated'
  | 'artist_followed'
  | 'search_performed'
  | 'recommendation_impression'
  | 'recommendation_selected';

export interface ListeningEvent {
  id: string; // UUIDv4 for deduplication
  userId: string;
  type: ListeningEventType;
  trackId?: string;
  timestamp: number; // Unix epoch ms
  positionSec: number;
  durationSec?: number;
  sourceContext?: {
    view: 'home' | 'search' | 'library' | 'album' | 'artist' | 'radio';
    shelfId?: string;
    query?: string;
  };
  audioQuality?: {
    codec: string;
    bitrate: number;
    tier: string;
  };
  networkType?: 'wifi' | 'cellular' | 'offline';
}
```

---

## 3. STRICT EVENT TRIGGERS & BOUNDARIES

| Event Type | Exact Firing Trigger | Semantic Meaning |
|---|---|---|
| `track_started` | ExoPlayer enters `STATE_READY` with `playWhenReady=true`. | Active audio rendering initiated. |
| `playback_progress`| Dispatched at 15s, 30s, and 50% milestones (exactly once per track). | Validates sustained engagement. |
| `track_completed` | Playback position reaches $\ge 80\%$ duration or natural `REASON_AUTO`. | Strong positive affinity signal ($+10$ points). |
| `track_skipped` | User clicks Next or selects new track before reaching 30s. | Distinguishes brief preview vs deliberate skip. |
| `track_replayed` | User clicks Previous to replay current song or loops via Repeat One. | Super-affinity signal ($+15$ points). |
| `recommendation_selected` | User taps a song card inside a recommendation shelf. | Feeds candidate CTR tracking. |

---

## 4. DEDUPLICATION & REACT FLURRY SUPPRESSION

In React 18, StrictMode double-mounting, high-frequency timeupdate events, and rapid seek operations can trigger dozens of duplicate telemetry events per second.
The `ListeningEventService` applies a two-tier deduplication filter:
1. **Time-Quantized Keying:**  
   `key = ${event.type}:${event.trackId}:${Math.floor(positionSec / 5)}`
2. **Sliding Memory Window:**  
   If the identical key was processed within the preceding `1000ms`, the event is dropped silently.
3. **Seek Scrubbing:**  
   During user slider scrubbing, progress events are suppressed until the seek completes (`seekTo` settles).

---

## 5. PRIVACY & SECURITY CONTROLS

- **Zero PII Collection:** Telemetry never collects user names, email addresses, phone numbers, or contacts.
- **Redaction of Streaming URLs:** Signed tokens and presigned S3/CDN URLs are scrubbed from telemetry logs.
- **Local Analytics Privacy:** If the user disables analytics in Settings (`settings.privacy.analyticsEnabled = false`), events are routed strictly to local IndexedDB for taste profile calculation and are **never** transmitted to cloud backends.
- **Zero Fabrication:** The system never creates artificial listening records.
