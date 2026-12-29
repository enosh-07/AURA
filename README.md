<div align="center">

# AURA

**Cross-Platform Music Player built with React 18, TypeScript, Capacitor 8, and AndroidX Media3**

[![Platforms](https://img.shields.io/badge/Platforms-Android%20%7C%20Windows%20%7C%20macOS%20%7C%20Linux-111827?style=for-the-badge)](https://github.com/enosh-07/AURA/releases/latest)
[![React](https://img.shields.io/badge/React-18.3-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Android Media3](https://img.shields.io/badge/Media3-ExoPlayer%201.5.1-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://developer.android.com/media/media3)
[![Tauri](https://img.shields.io/badge/Desktop-Tauri%20v2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![Vitest](https://img.shields.io/badge/Tests-562%20Passing-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)](#testing--verification)
[![License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)

[Features](#-key-features) • [Architecture](#-architecture) • [Tech Stack](#-tech-stack) • [Getting Started](#-getting-started) • [Security](#-security) • [Roadmap & Limitations](#-known-limitations)

</div>

---

## Overview

**AURA** is a modern, offline-first music streaming and local library player engineered for **Android** (via **Capacitor 8** + native **Java/Kotlin** services) and **Desktop** (**Tauri v2**). Unlike typical hybrid players that rely solely on WebView `<audio>`, AURA routes playback through a native **AndroidX Media3 `MediaLibraryService`** bound to **Float32 `DynamicsProcessing` hardware DSP**, backed by an **embedded on-device Java REST server** and **SQLite (`dev.db`)**.

---

## ✨ Key Features

| Category | Capabilities |
| :--- | :--- |
| **Native Playback & Media3** | Background `MediaLibraryService` foreground service with `WakeLock` / `WifiLock`, lock-screen & notification controls, Bluetooth AVRCP hardware buttons, and Android Auto browse tree (`Liked Songs`, `Recently Played`, `Playlists`) + voice search. |
| **Hardware Audio DSP** | Android 9+ Float32 **`DynamicsProcessing`** attached via `onAudioSessionIdChanged`: 5-band Post-EQ (`60 Hz`–`14 kHz`), broadband MBC **Sound Check** loudness normalization, and a `-0.5 dB` brickwall anti-clipping limiter (plus Web Audio API fallback). |
| **Smart Stream Quality** | Configurable **Auto**, **90 kbps**, **160 kbps**, and **320 kbps** streaming tiers with seamless bitrate handling and automatic session recovery if paused for long periods or reclaimed by the OS. |
| **Accurate Album & OST Search** | Word-boundary token ranking, core-title normalization, and OST/BGM query expansion across both Java backend and React UI—preventing false substring hits on short titles (e.g., `"leo"`) and prioritizing official soundtracks (e.g., `"vikram ost"`). |
| **Offline-First Library** | Batch **Download All** for Liked Songs, Albums, and Playlists with cancel controls, **Wi-Fi Only** guard, configurable storage cap eviction (`500 MB` / `1 GB` / `2 GB`), magic-byte audio verification, and local SQLite persistence (`dev.db`). |
| **Responsive 90 Hz UI & Lyrics** | Incremental scroll windowing (`useIncrementalList` + `IntersectionObserver`) for large libraries, instant Liked Songs filter/sort, progressive left-to-right synced lyrics sweep, dual/translated lyrics via LRCLIB, and a native Android home-screen widget. |
| **Authentication & Sync** | **Supabase** Email OTP & Google OAuth authentication with single-use cryptographic `state` CSRF validation and PostgreSQL Row Level Security (RLS). |

---

## 🏗 Architecture

```mermaid
flowchart LR
    UI["React 18 + TypeScript + Zustand\n(Tailwind CSS, Framer Motion)"]
    CAP["Capacitor 8 Custom Bridges\n(AuraExoPlayerPlugin, AuraBackendPlugin)"]
    MEDIA["AndroidX Media3 1.5.1\n(ExoPlayer + MediaLibraryService)"]
    DSP["Hardware Audio DSP\n(Float32 DynamicsProcessing\n5-Band EQ + MBC + -0.5 dB Limiter)"]
    SRV["Embedded Loopback Server\n(127.0.0.1 Java ServerSocket\n+ Token Auth)"]
    DB[("Android SQLite\n(dev.db) + IndexedDB")]
    CLOUD["Supabase (Auth + RLS)\n& Music / Lyrics APIs"]

    UI --> CAP
    UI --> SRV
    UI --> CLOUD
    CAP --> MEDIA
    MEDIA --> DSP
    SRV --> DB
    SRV --> CLOUD
```

---

## 🛠 Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18 (`^18.3.1`), TypeScript (`~5.7.2`), Tailwind CSS (`^3.4.17`), Framer Motion, Zustand (`^5.0.3`), Lucide React, Vite (`^6.1.0`), Web Audio API |
| **Native Android** | Java 17, Kotlin, Gradle (`compileSdk 36`, `minSdk 24`), Capacitor 8 (`com.aura.app`), AndroidX Media3 `1.5.1` (`ExoPlayer`, `MediaLibraryService`, `OkHttp`), `DynamicsProcessing`, `Spatializer`, `AppWidgetProvider` |
| **Backend & Data** | Embedded Java `ServerSocket` loopback REST API (`127.0.0.1`), Android SQLite (`dev.db`), IndexedDB (`idb-keyval`), Supabase (`@supabase/supabase-js` + PostgreSQL RLS), Socket.IO Client |
| **Desktop & Tooling** | Tauri v2 (Rust shell), Vitest (`^5.0.5`), `tsc --noEmit`, GitHub Actions CI/CD, ADB |

---

## 📂 Repository Structure

```text
AURA/
├── android/                  # AURA Mobile (React 18 + Capacitor 8 + AndroidX Media3)
│   ├── src/                  # Frontend UI, hooks, Zustand stores, AudioEngine, search & utils
│   ├── tests/                # 52 Vitest test suites (562 tests)
│   └── android/              # Native Android project (MediaLibraryService, DSP, SQLite, Widget)
├── desktop/                  # AURA Desktop (Tauri v2 + Rust shell + React UI)
├── supabase/migrations/      # PostgreSQL RLS & schema migrations
├── docs/reports/             # Technical audits & implementation reports
├── scripts/                  # Release readiness & repository validation scripts
├── .github/workflows/        # Automated security audits & cross-platform release builds
├── .env.example              # Safe environment variable template (placeholders only)
├── RUN-ON-PHONE.bat          # Quick Windows ADB build/install helper
└── SECURITY.md               # Security policy & vulnerability disclosure
```

---

## 🚀 Getting Started

### Prerequisites
- **Node.js 20+** and **npm**
- **Android Studio / JDK 17 + Android SDK** (for building Android APKs)
- **Rust toolchain** (optional, for Tauri desktop builds)

### Environment Setup
Copy `.env.example` to `.env` (or `android/.env`) and fill in your own Supabase project credentials:
```bash
cp .env.example .env
```
> `.env`, `.env.local`, `google-services.json`, keystores, APKs, and local SQLite databases are strictly gitignored.

### Run & Build (Android)
```bash
cd android
npm install

# Type-check & run tests
npx tsc --noEmit
npx vitest run

# Build web assets, sync Capacitor, and compile Debug APK
npm run mobile:sync
cd android
./gradlew assembleDebug
```
Output APK: `android/android/app/build/outputs/apk/debug/app-debug.apk`

Install on a connected phone without wiping saved likes/playlists:
```bash
adb install -r android/android/app/build/outputs/apk/debug/app-debug.apk
```
*(Or use `RUN-ON-PHONE.bat` on Windows.)*

### Run & Build (Desktop)
```bash
npm run desktop:install
npm run desktop:dev       # Development mode
npm run desktop:build     # Production installer bundle
```

---

## 🧪 Testing & Verification

| Check | Command | Latest Result |
| :--- | :--- | :--- |
| TypeScript check | `cd android && npx tsc --noEmit` | Passing |
| Unit & regression suite | `cd android && npx vitest run` | **52 test files / 562 tests passing** |
| Android APK build | `cd android/android && ./gradlew assembleDebug` | **BUILD SUCCESSFUL** |
| Secret scanning | GitGuardian + Gitleaks CI | **0 secrets detected** |

---

## 🔒 Security

- **TLS-First Networking**: Global `cleartextTrafficPermitted="false"` in `network_security_config.xml`; narrow cleartext exceptions restricted solely to `127.0.0.1`, `localhost`, and `10.0.2.2`.
- **Authenticated Loopback API**: Per-session `X-Aura-Loopback-Token` generated with `SecureRandom` plus allowlisted dynamic CORS (`Vary: Origin`).
- **Cloud & Auth Safety**: Supabase PostgreSQL Row Level Security (RLS) migrations, OAuth CSRF `state` validation, and debug WebView inspection gated behind `FLAG_DEBUGGABLE`.
- See [SECURITY.md](SECURITY.md) for reporting guidelines.

---

## 🧭 Known Limitations

- Third-party/public catalogs provide compressed audio streams (up to `320 kbps`), not commercially licensed `24-bit/192 kHz` studio masters or commercial podcasts.
- External lyrics APIs (e.g., LRCLIB) mainly supply line-level timestamps; AURA interpolates smoothly across each line span rather than syllable-level karaoke JSON.
- Hardware casting (Chromecast / Spotify Connect) and global multi-user collaborative filtering require external relay/production backend infrastructure.

---

## 📦 Releases

Download prebuilt artifacts from [GitHub Releases](https://github.com/enosh-07/AURA/releases/latest). Pushing a version tag (`v*`) triggers `.github/workflows/release.yml` to build desktop and Android artifacts automatically.

## 📄 License

MIT © [enosh-07](LICENSE)
