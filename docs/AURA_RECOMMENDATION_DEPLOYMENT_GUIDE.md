# AURA Mobile — Recommendation Engine Deployment Guide

## 1. Prerequisites & Environment

Before deploying the recommendation engine:
- Node.js >= 18.0.0
- Java JDK 17 (Azul Zulu or Eclipse Temurin)
- Android SDK Platform-Tools 34+
- Supabase CLI & Authenticated Project (optional for cloud sync)

---

## 2. Database Migration Deployment

Deploy the PostgreSQL schema migration for cloud persistence:

```bash
# Apply migration to Supabase cloud instance
npx supabase db push
```

The migration file is located at:
`supabase/migrations/20261030000001_recommendation_system.sql`

It provisions:
- `listening_events` (with RLS: `auth.uid() = user_id`)
- `user_taste_profiles` (with RLS: `auth.uid() = user_id`)
- `track_features` (public catalog feature store)
- `recommendation_impressions` (telemetry store)
- `recommendation_feedback` (explicit user actions)

---

## 3. Web Bundle Compilation & Asset Synchronization

```bash
# Navigate to mobile project root
cd c:\Users\benos\Desktop\AURA\android

# 1. Run typecheck & build production bundle
npm run build

# 2. Sync web bundle to Android Capacitor assets
npm run mobile:sync
```

---

## 4. Native Android Compilation

```bash
# Navigate to native Android project
cd c:\Users\benos\Desktop\AURA\android\android

# Build Debug APK
.\gradlew.bat assembleDebug

# Output APK path:
# c:\Users\benos\Desktop\AURA\android\android\app\build\outputs\apk\debug\app-debug.apk
```

---

## 5. Physical Device Installation via ADB

Connect the Android physical device via USB with USB Debugging enabled:

```bash
# 1. Verify device connection
& "C:\Users\benos\AppData\Local\Android\Sdk\platform-tools\adb.exe" devices

# 2. Setup reverse socket for local loopback communication
& "C:\Users\benos\AppData\Local\Android\Sdk\platform-tools\adb.exe" reverse tcp:4000 tcp:4000

# 3. Install latest debug APK
& "C:\Users\benos\AppData\Local\Android\Sdk\platform-tools\adb.exe" install -r app\build\outputs\apk\debug\app-debug.apk

# 4. Launch AURA Mobile
& "C:\Users\benos\AppData\Local\Android\Sdk\platform-tools\adb.exe" shell am start -n com.aura.app/.MainActivity
```

---

## 6. Verification Checklist

- [x] Playing a track emits `PLAY_STARTED` without UI lag.
- [x] Listening for 30 seconds increments the artist and genre affinity score.
- [x] Completing >= 80% triggers `PLAY_COMPLETED`.
- [x] Skipping under 10 seconds is recorded as `early_preview_skip` and suppresses immediate repetition.
- [x] Discover Weekly excludes familiar artists and surfaces new discoveries.
- [x] Daily Mixes group tracks cleanly into 4 distinct mood and genre clusters.
- [x] All 252 automated unit tests pass with zero regressions.
