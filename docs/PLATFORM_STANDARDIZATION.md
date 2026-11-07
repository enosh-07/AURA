# AURA Platform Standardization & Architecture Guide

**Version:** 1.0.0  
**Status:** Standardized & Verified  
**Target Repository:** AURA Music Player (`c:\Users\benos\Desktop\AURA`)

---

## 1. Executive Summary

AURA is a high-fidelity, cross-platform music streaming and local audio workstation. To ensure release-grade stability, zero configuration friction, and long-term maintainability, the project has consolidated its platform targets around two unified native shells and a single canonical frontend core.

```
                      +-------------------------------------------------------+
                      |                      AURA CLIENTS                     |
                      |                                                       |
                      |    [Tauri v2 Desktop]           [Capacitor 8 Mobile]  |
                      |     (Windows / macOS)             (Android / iOS)     |
                      +-------------------------------------------------------+
                                                  |
                         +------------------------+------------------------+
                         |                                                 |
                         v                                                 v
           +---------------------------+                     +---------------------------+
           |       FRONTEND CORE       |                     |     EMBEDDED BACKENDS     |
           | React 18 + TypeScript 5.7 |                     | Desktop: Node.js + SQLite |
           | Vite 6 Static SPA         | <=================> | Mobile:  Java + Android DB|
           | Zustand Stores (11)       |   Loopback REST/WS  | Loopback Port 4000-4010   |
           +---------------------------+                     +---------------------------+
```

---

## 2. Standardized Platform Matrix

| Platform Target | Shell Runtime | Embedded Backend Technology | Persistence Engine | Build & Dev Command |
| :--- | :--- | :--- | :--- | :--- |
| **Windows Desktop** | Tauri v2 (`src-tauri`) | Standalone Node.js (`resources/node.exe`) + Express | SQLite (`dev.db` in `%APPDATA%\com.aura.player`) | `npm run tauri:dev`<br>`npm run tauri:build` |
| **macOS / Linux** | Tauri v2 (`src-tauri`) | Standalone Node.js + Express | SQLite (`dev.db` in `$XDG_DATA_HOME`) | `npm run tauri:build` |
| **Android Mobile** | Capacitor 8 (`android/`) | Native Java Microserver (`AuraEmbeddedServer.java`) | Android SQLite (`AuraDatabaseHelper.java`) | `npm run cap:android`<br>`npm run cap:run:android` |
| **iOS Mobile** | Capacitor 8 (`ios/`) | Loopback Microserver / CoreData bridge | Native SQLite / IndexedDB | `npm run cap:ios` |
| **Production Web** | Vite SPA (`dist/`) | Loopback or configured cloud API | Client IndexedDB (`idbStorage.ts`) | `npm run dev`<br>`npm run build` |

---

## 3. Platform Consolidation Decisions

### A. Mobile Build Target: Capacitor 8 (Standardized)
- **Previous State:** Dual-stack experimental setup with Capacitor 8 in `android/` and an unconfigured Tauri Mobile scaffold in `src-tauri/gen/android/`.
- **Decision:** **Standardized strictly on Capacitor 8.**
- **Rationale:**
  1. Capacitor 8 has mature, verified native plugins for background media sessions (`@capgo/capacitor-media-session`), filesystem, notifications, and local file pickers.
  2. Android cannot run native desktop Node.js/Prisma binaries without glibc userland emulators. Capacitor enables our zero-dependency native Java embedded loopback HTTP server (`AuraEmbeddedServer.java`) backed by Android's native SQLite engine (`AuraDatabaseHelper.java`).
  3. The experimental `src-tauri/gen/android` scaffold has been cleanly removed, saving disk space and eliminating IDE Gradle sync conflicts.

### B. Web Build Target: Unified Vite SPA (Standardized)
- **Previous State:** Secondary Next.js prototype in `app/` containing stubbed routes and dynamic imports of the Vite Shell.
- **Decision:** **Vite 6 SPA (`src/` + `index.html`) is the canonical frontend.**
- **Rationale:**
  1. Tauri desktop and Capacitor mobile both package Vite's static `dist/` bundle directly into native webviews.
  2. Maintaining a separate Next.js SSR server creates duplicate routing, inconsistent state hydration, and doubles bundle maintenance without adding offline playback capabilities.
  3. For web hosting, Vite SPA deploys with zero configuration to Cloudflare Pages, Vercel, Netlify, or AWS S3/CloudFront.

---

## 4. Multi-Device Playback Synchronization (Spotify Connect Style)

AURA implements seamless cross-device listening handoff across Desktop, Mobile, and Web:

1. **Stable Device Identity:** Each client generates and persists a stable device ID (`aura_device_id` in localStorage) and detects a human-friendly name (`Windows PC`, `Android Device`, `Chrome Web Player`).
2. **Device Registration:** Authenticated clients automatically register via `POST /api/v1/devices/register` on launch.
3. **Discovery & Handoff:**
   - The **Device Selector** in `MiniPlayer.tsx` and `FullscreenPlayer.tsx` queries active user devices via `GET /api/v1/devices`.
   - Selecting a target device invokes `POST /api/v1/devices/transfer`, seamlessly pushing track ID, playback position, queue, and volume to the target while pausing the local client.

---

## 5. Development & Verification Workflow

```bash
# 1. Standard Web / Desktop Development
npm run dev               # Starts Vite dev server on port 3000
npm run dev:backend       # Starts Node.js backend on loopback port 4000
npm run dev:all           # Concurrently launches backend and frontend

# 2. Desktop Verification
npm run build:all         # Builds Vite SPA and packages resources into src-tauri
npm run tauri:dev         # Launches native Tauri desktop window with supervisor

# 3. Android Mobile Verification
npm run cap:sync          # Builds frontend and syncs web assets into android/
npm run cap:android       # Opens project in Android Studio
npm run cap:run:android   # Assembles and launches APK onto connected device / emulator
```
