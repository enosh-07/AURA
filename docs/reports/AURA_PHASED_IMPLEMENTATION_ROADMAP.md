# AURA MOBILE — PHASED IMPLEMENTATION ROADMAP

**Document Reference:** `AURA_PHASED_IMPLEMENTATION_ROADMAP.md`  
**Classification:** Master Implementation Schedule & Execution Roadmap  
**Methodology:** Sequential Phase-by-Phase Development with Mandatory Sign-Off Gates  
**Guiding Principle:** Systematic improvement of the existing application without rebuilding from scratch  

---

## 1. MASTER PHASE EXECUTION MATRIX

```mermaid
flowchart TD
    P0["PHASE 0: Comprehensive Audit & Baseline (COMPLETED)"] --> P1["PHASE 1: Playback Reliability Foundation (P0)"]
    P1 --> G1{"Gate 1: Playback Sign-off"}
    
    G1 -->|Approved| P2["PHASE 2: Real Audio Quality Engine (P0)"]
    P2 --> G2{"Gate 2: Quality Sign-off"}
    
    G2 -->|Approved| P3["PHASE 3: Unified Music Catalogue (P1)"]
    P3 --> P4["PHASE 4: Professional Search Engine (P1)"]
    P4 --> P5["PHASE 5: Complete Artist & Album Experience (P1)"]
    P5 --> G3{"Gate 3: Catalogue & Search Sign-off"}
    
    G3 -->|Approved| P6["PHASE 6: User Library & Cloud Sync (P1)"]
    P6 --> P7["PHASE 7: Listening Event Pipeline (P1)"]
    P7 --> G4{"Gate 4: Persistence & Telemetry Sign-off"}
    
    G4 -->|Approved| P8["PHASE 8: Hybrid Recommendation Engine (P2)"]
    P8 --> P9["PHASE 9: Lyrics & Translation Intelligence (P2)"]
    P9 --> P10["PHASE 10: AURA Replay & AURA Radar (P2)"]
    P10 --> G5{"Gate 5: Discovery & Signature Features Sign-off"}
    
    G5 -->|Approved| P11["PHASE 11: Observability & Monitoring"]
    P11 --> P12["PHASE 12: Security Hardening & Audit"]
    P12 --> P13["PHASE 13: End-to-End Validation & Release"]
```

---

## 2. DETAILED PHASE SPECIFICATIONS & EXIT GATES

### PHASE 0: AUDIT & ARCHITECTURAL BASELINE (STATUS: COMPLETED)
- **Deliverables:**
  1. Full 15-dimension architecture audit in `AURA_CURRENT_ARCHITECTURE_AUDIT.md`.
  2. Complete set of 15 architectural blueprint specifications.
  3. Immutable baseline Git checkpoint on `checkpoint/phase-0-baseline` (`commit a130db6`).
- **Exit Criteria:** Approval from User before modifying application code.

---

### PHASE 1: PLAYBACK RELIABILITY FOUNDATION (PRIORITY: P0)
- **Objective:** Eliminate song selection misrouting, 30-second stream cutoffs, and background playback freezing.
- **Detailed Tasks:**
  1. Consolidate playback dispatching into `PlaybackCoordinator.service.ts` with monotonic `TransactionID` tokens.
  2. Enforce strict `MEDIA_ITEM_TRANSITION_REASON_AUTO` filtering in `useAudioStore.ts` to prevent premature auto-skips on manual selection.
  3. Implement two-item native lookahead queue (`setNextMediaItem`) in `AuraExoPlayerPlugin.java` to guarantee gapless transitions under Android Doze mode.
  4. Ensure `AuraPlaybackService.java` is the single authoritative `MediaSessionService` with full `MediaStyleNotificationHelper` actions (`ACTION_PREV`, `ACTION_PLAY_PAUSE`, `ACTION_NEXT`).
- **Exit Gate:** Zero track-selection races; full-length songs stream beyond 3m 30s; continuous playback survives screen lock.

---

### PHASE 2: REAL AUDIO QUALITY ENGINE (PRIORITY: P0)
- **Objective:** Ensure audio quality settings reflect actual stream delivery with verified decoder telemetry.
- **Detailed Tasks:**
  1. Map quality preferences (`LOW`, `STANDARD`, `HIGH`, `LOSSLESS`, `HI_RES`) to exact provider capabilities.
  2. Implement live decoder telemetry in `AudioEngine.ts` listening to `audioFormatChanged` events from ExoPlayer.
  3. Ensure truthful quality badges in `AudioQualityPanel.tsx` (explicitly labeling provider-limited downscaled streams).
  4. Verify genuine bit-perfect hardware bypass when "Original / Flat Reference" EQ preset is selected.
- **Exit Gate:** Quality selection verifiably changes audio source bitrate; no false lossless claims.

---

### PHASE 3: UNIFIED MUSIC CATALOGUE (PRIORITY: P1)
- **Objective:** Establish canonical track and artist entities with stable deduplicated identifiers.
- **Detailed Tasks:**
  1. Implement canonical identity generator combining ISRC matching and normalized title + primary artist hashing.
  2. Create SQLite `ProviderTrackMapping` table linking JioSaavn, iTunes, and local audio files to canonical tracks.
  3. Deploy safeguards against incorrect merging of remasters, acoustic versions, live recordings, and remixes.
- **Exit Gate:** Stable canonical IDs survive across search results, library persistence, and playback queues.

---

### PHASE 4: PROFESSIONAL SEARCH ENGINE (PRIORITY: P1)
- **Objective:** High-speed parallel search with zero silent empty drops and resilient direct provider fallbacks.
- **Detailed Tasks:**
  1. Query JioSaavn and iTunes APIs in parallel with bounded timeouts (3500ms) and AbortController cancellation.
  2. Implement client-side direct provider fallback in `apiClient.ts` if the embedded loopback server is starting up or unreachable.
  3. Render rich tactile empty states with retry triggers and popular query suggestions in `SearchView.tsx`.
- **Exit Gate:** Queries for popular and regional artists return verified songs, artists, and albums 100% of the time.

---

### PHASE 5: COMPLETE ARTIST AND ALBUM EXPERIENCE (PRIORITY: P1)
- **Objective:** Comprehensive artist discographies and album views without arbitrary 30-track limits.
- **Detailed Tasks:**
  1. Implement multi-page pagination in `artistDiscography.service.ts` indexing full artist catalogs (>100 tracks).
  2. Categorize artist pages into Top Tracks, Studio Albums, Singles & EPs, and Collaborations.
  3. Preserve track numbering and continuous sequential album playback in `AlbumView.tsx`.
- **Exit Gate:** Artist discographies report genuine complete catalog counts; album playback preserves original track order.

---

### PHASE 6: USER LIBRARY AND CLOUD SYNCHRONISATION (PRIORITY: P1)
- **Objective:** Offline-first durable local persistence with idempotent Supabase cloud replication.
- **Detailed Tasks:**
  1. Implement durable pending mutation queue in `idbStorage.ts` for offline likes and playlist modifications.
  2. Build idempotent background sync worker pushing mutations to Supabase PostgreSQL with RLS.
  3. Enforce strict session purging upon user sign-out to prevent cross-account data leakage.
- **Exit Gate:** Library operations work 100% offline and reconcile seamlessly upon network reconnection without data loss.

---

### PHASE 7: LISTENING EVENT PIPELINE (PRIORITY: P1)
- **Objective:** Privacy-first telemetry capturing meaningful playback engagement.
- **Detailed Tasks:**
  1. Deploy centralized `listeningEvent.service.ts` with time-quantized deduplication window.
  2. Record track start, 15s/30s/50% milestones, completion ($\ge 80\%$), skips, and replays.
  3. Maintain durable local queue in SQLite `ListeningEvent` table with zero PII.
- **Exit Gate:** Telemetry generates accurate session summaries without duplicate event flurries or fabricated history.

---

### PHASE 8: HYBRID RECOMMENDATION ENGINE (PRIORITY: P2)
- **Objective:** Two-stage recommendation system inspired by Spotify Discover Weekly and JioSaavn regional charts.
- **Detailed Tasks:**
  1. Implement Stage 1 candidate generation combining local pool, similar artists, and regional trending streams.
  2. Implement Stage 2 multi-factor scoring with exponential affinity decay, repetition penalties, and diversity caps.
  3. Assemble 14 independent recommendation shelves in `HomeView.tsx`.
- **Exit Gate:** Recommendations dynamically adapt to real user listening behavior without fabricating historical data.

---

### PHASE 9: LYRICS AND LANGUAGE INTELLIGENCE (PRIORITY: P2)
- **Objective:** Universal timed lyrics synchronization and multi-language English translation.
- **Detailed Tasks:**
  1. Refine multi-tier lyrics lookup (Embedded tags -> Backend -> LRCLIB).
  2. Enhance English translation service for regional languages (Tamil, Telugu, Hindi, Malayalam, Punjabi, etc.).
  3. Support Original, English Translation, and Dual synchronized display modes.
- **Exit Gate:** Lyrics synchronize smoothly to playback position; translation maintains line-by-line alignment.

---

### PHASE 10: AURA REPLAY AND AURA RADAR (PRIORITY: P2)
- **Objective:** Signature listening review and real-time trend intelligence.
- **Detailed Tasks:**
  1. Build AURA Replay aggregating verified listening events into monthly/yearly listening statistics.
  2. Build AURA Radar highlighting rising tracks, regional breakouts, and emerging genres.
- **Exit Gate:** Replay metrics match recorded database events exactly; Radar distinguishes provider vs AURA signals.

---

### PHASE 11: MONITORING AND OBSERVABILITY
- **Objective:** Structured logging with correlation IDs, latency tracking, and crash protection.
- **Exit Gate:** Diagnostic logs redact sensitive tokens and provide root-cause traces for streaming anomalies.

---

### PHASE 12: ARCHITECTURE AND SECURITY HARDENING
- **Objective:** Rigorous adherence to OWASP MASVS and Android 14 security controls.
- **Exit Gate:** Cleartext restricted; RLS enforced; loopback server protected against cross-site requests.

---

### PHASE 13: END-TO-END VALIDATION AND RELEASE
- **Objective:** Final physical device validation, full regression test execution, and production APK signing.
- **Exit Gate:** All 25 test suites pass; physical device sign-off signed by QA Lead; release APK generated.

---

## 3. MANDATORY PHASE 0 APPROVAL REQUEST

In strict compliance with the directive:
> **"START WITH PHASE 0 ONLY. Inspect the repository, create the audit and architecture roadmap, then stop and request approval before modifying application code."**

We have completed the mandatory Phase 0 inspection and produced all 15 master architectural documents. **No application source code has been altered.** We now pause and await your explicit approval to proceed to Phase 1 (Playback Reliability Foundation).
