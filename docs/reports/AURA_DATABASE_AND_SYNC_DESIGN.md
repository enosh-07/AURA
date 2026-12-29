# AURA MOBILE — DATABASE AND CLOUD SYNCHRONISATION DESIGN

**Document Reference:** `AURA_DATABASE_AND_SYNC_DESIGN.md`  
**Classification:** Persistence Architecture & Offline-First Data Replication  
**Technologies:** SQLite 3 (Android Sandbox), IndexedDB (`idb-keyval`), Supabase PostgreSQL (RLS), Supabase Realtime  

---

## 1. STORAGE TIERS & DATA TOPOLOGY

```mermaid
flowchart TD
    UI["React UI State (Zustand)"]
    
    subgraph CLIENT_STORAGE["Client-Side Offline-First Storage"]
        IDB["IndexedDB (idbStorage.ts - High-Speed Read Cache)"]
        MutQueue["Durable Pending Mutation Queue (IndexedDB)"]
        SQLite["Android SQLite (dev.db via AuraDatabaseHelper.java)"]
    end

    subgraph SYNC_WORKER["Background Sync Subsystem"]
        SyncMgr["RealtimeSync.ts & LibrarySyncWorker"]
        NetMonitor["Capacitor Network Listener"]
    end

    subgraph CLOUD_BACKEND["Cloud Database (Supabase PostgreSQL)"]
        Postgres["PostgreSQL Tables (User, Likes, Playlists, History)"]
        RLS["Row Level Security Policies (auth.uid() = user_id)"]
        Realtime["Supabase Realtime Pub/Sub Channels"]
    end

    UI -->|"1. Optimistic Write"| IDB
    UI -->|"2. Append Pending"| MutQueue
    UI -->|"3. Loopback Sync"| SQLite
    
    MutQueue --> SyncMgr
    NetMonitor -->|"Online Event"| SyncMgr
    SyncMgr -->|"4. Idempotent Batch Push"| Postgres
    Postgres --> RLS
    Postgres --> Realtime
    Realtime -->|"5. Remote Mutation Broadcast"| SyncMgr
    SyncMgr -->|"6. Cache Reconcile"| IDB
```

---

## 2. THE THREE STORAGE TIERS

### Tier 1: High-Speed Web Client Cache (IndexedDB)
- **Engine:** `idb-keyval` wrapped in [`idbStorage.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/idbStorage.ts).
- **Scope:** Liked track objects, playlist entities, cached lyrics, listening history, pending mutation log.
- **Access Latency:** < 5 milliseconds. Eliminates network waterfalls during UI startup.

### Tier 2: Persistent Native Database (SQLite `dev.db`)
- **Engine:** Android `SQLiteOpenHelper` in [`AuraDatabaseHelper.java`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/java/com/aura/app/AuraDatabaseHelper.java).
- **Scope:** Structured catalog tables, track stream caches, hardware EQ presets, listening events.
- **Location:** Private app sandbox (`/data/user/0/com.aura.app/databases/dev.db`).

### Tier 3: Cloud Database (Supabase PostgreSQL)
- **Engine:** Managed PostgreSQL 15+ with pg_crypto.
- **Scope:** Multi-device synchronized library, shared playlist collaborations, social room presence.
- **Protection:** Strict Row Level Security (RLS) guaranteeing that user A cannot inspect or modify user B's library.

---

## 3. IDEMPOTENT SYNCHRONISATION & CONFLICT RESOLUTION

### 3.1 Durable Pending Mutation Queue
When an offline user likes a song or reorders a playlist:
1. The UI updates optimistically with zero delay.
2. A mutation payload is appended to IndexedDB table `pending_mutations`:
   ```json
   {
     "mutationId": "mut_c89b2190-7d9a-4e20-94a1",
     "entity": "UserLikedTrack",
     "action": "INSERT",
     "trackId": "saavn_101",
     "clientTimestamp": 1730958000000,
     "retryCount": 0
   }
   ```
3. When the network reconnects, `LibrarySyncWorker` flushes pending mutations in chronological order using idempotent SQL statements (`ON CONFLICT (user_id, track_id) DO NOTHING`).

### 3.2 Conflict Resolution Heuristic: Last-Write-Wins (LWW)
- Every record maintains `updated_at` (server timestamp) and `client_updated_at`.
- If an entity was updated on Device A and Device B while offline, the server timestamp wins.
- Playlist track lists resolve ordering conflicts by taking the union of unique track IDs with server-assigned index positions.

---

## 4. ACCOUNT ISOLATION & SESSION PURGING

To prevent privacy violations and cross-user data leakage on shared devices:
1. Upon user sign-out (`useAuthStore.signOut()`):
   - Auth tokens (`aura_auth_token`, `aura_refresh_token`) are purged from LocalStorage.
   - IndexedDB cached liked songs and private playlists are flushed (`idbService.clearUserLibrary()`).
   - SQLite `UserLikedTrack` rows belonging to that `userId` are unmounted.
2. The UI resets smoothly to the default Guest/Local state without requiring an application restart.
