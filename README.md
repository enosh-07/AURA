# AURA — Next-Generation Music Player (Desktop + Android)

<div align="center">

![AURA Banner](https://img.shields.io/badge/AURA-v1.0.0-00f2fe?style=for-the-badge&logoColor=white)
![Platforms](https://img.shields.io/badge/Platforms-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20Android-f3c5a6?style=for-the-badge)
![Media3 ExoPlayer](https://img.shields.io/badge/Android-Media3%20ExoPlayer%201.5.1-4CAF50?style=for-the-badge&logo=android)
![Tauri](https://img.shields.io/badge/Desktop-Tauri%20v2%20(Rust)-FFC107?style=for-the-badge&logo=tauri)
![License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)

**An ultra-modern, high-fidelity lossless music player engineered for desktop and Android.**

[Direct Downloads](#-direct-downloads) • [Repository Structure](#-repository-structure) • [AURA Desktop](#-aura-desktop) • [AURA Android & Media3](#-aura-android--media3-exoplayer) • [CI/CD Releases](#-automated-releases)

</div>

---

## 🚀 Direct Downloads

Validated, production-ready installers are automatically generated on every tag push via GitHub Actions:

| Platform | Format | Description | Download |
|:---|:---|:---|:---|
| **Windows** | `.exe` / `.msi` | Native Windows desktop app with SMTC & local database | [Releases](https://github.com/enosh-07/AURA/releases/latest) |
| **macOS** | `.dmg` | Universal Apple Silicon & Intel application bundle | [Releases](https://github.com/enosh-07/AURA/releases/latest) |
| **Linux** | `.AppImage` / `.deb` | High-performance standalone desktop package | [Releases](https://github.com/enosh-07/AURA/releases/latest) |
| **Android** | `aura-android.apk` | Native Android app with AndroidX Media3 ExoPlayer | [Releases](https://github.com/enosh-07/AURA/releases/latest) |

---

## 🏛 Repository Structure

A clean, minimal, modular repository keeping Desktop and Android independent and maintainable:

```
AURA/
├── desktop/                  # AURA Desktop (Tauri v2 + React 18 + Embedded Node.js Backend)
│   ├── src/                  # Desktop UI (Studio, 10-Band EQ, Spectrum Visualizer, Lyrics)
│   ├── src-tauri/            # Rust Desktop Shell (Windows SMTC, backend supervisor, file ops)
│   ├── backend/              # Embedded Node.js API runtime & SQLite database (Prisma)
│   ├── scripts/              # Desktop staging scripts (prepare-desktop-bundle.cjs)
│   └── package.json          # Desktop scripts (tauri:dev, tauri:build)
│
├── android/                  # AURA Android (Capacitor 8 + AndroidX Media3 ExoPlayer 1.5.1)
│   ├── app/                  # Native Android source (AuraExoPlayerPlugin, AuraPlaybackService)
│   ├── gradle/wrapper/       # Hermetic Gradle 8.13 wrapper
│   ├── src/                  # Mobile UI (MobileNav bottom bar, touch gestures, ExoPlayer bridge)
│   ├── capacitor.config.ts   # Mobile configuration (com.aura.player)
│   └── package.json          # Mobile scripts (mobile:build, mobile:sync, mobile:apk:debug)
│
├── docs/                     # Architecture, security & comprehensive build guides
│   ├── ARCHITECTURE.md       # Full cross-platform architecture overview
│   ├── DESKTOP_SETUP.md      # Desktop setup & Tauri compilation instructions
│   ├── ANDROID_SETUP.md      # Android SDK, Media3 ExoPlayer & APK build guide
│   ├── STORAGE_AND_STREAMING.md # Lossless audio codecs & R2 configuration
│   └── SECURITY.md           # Security disclosure policy
│
├── scripts/                  # Repository validation & release integrity scripts
│   └── verify-release-readiness.cjs # Pre-release automated sanity verification
│
├── .github/workflows/        # CI/CD: Automated multi-platform desktop & APK releases
├── .gitignore                # Multi-tier exclusion for secrets, build outputs & caches
├── .gitattributes            # Line ending and binary file configuration
├── .env.example              # Safe environment variable template (placeholders only)
└── README.md                 # Project documentation
```

---

## 🖥 AURA Desktop

AURA Desktop runs as a lightweight, memory-efficient native application with an embedded Node.js backend supervisor.

### Quick Start:
```bash
# 1. Install dependencies
npm run desktop:install

# 2. Launch Desktop Development (1-Click)
npm run desktop:dev
```

### Production Build:
```bash
npm run desktop:build
```
Installers will be generated in `desktop/src-tauri/target/release/bundle/`.

👉 Read the full [Desktop Setup Guide](docs/DESKTOP_SETUP.md).

---

## 📱 AURA Android & Media3 ExoPlayer

AURA Android features a dedicated native audio pipeline powered by **AndroidX Media3 ExoPlayer 1.5.1**, replacing standard browser audio with a native foreground playback service.

### Key Capabilities:
- **Foreground Playback Service (`AuraPlaybackService.java`):** True background playback that will not suspend when the screen turns off.
- **Lock Screen Media Controls:** Native Android notification controls with play, pause, next, previous, and seek bar.
- **Dynamic Bitrate Switching:** Seamlessly switches between 160 kbps (Standard) and 320 kbps (HQ Lossless CD) streams in ExoPlayer.
- **Embedded Local Micro-Server (`AuraEmbeddedServer.java`):** Zero-dependency loopback micro-server providing offline catalog access and SQLite persistence.

### Quick Start (Build & Run on Connected Phone):
```cmd
cd android
RUN-ON-PHONE.bat
```

### Manual APK Build:
```bash
cd android
npm run mobile:build
npm run mobile:sync
npm run mobile:apk:debug
```
Output APK: `android/android/app/build/outputs/apk/debug/app-debug.apk`

👉 Read the full [Android Setup Guide](docs/ANDROID_SETUP.md).

---

## 🤖 Automated Releases

Tagging a commit triggers the GitHub Actions workflow in `.github/workflows/release.yml`:

```bash
git tag v1.0.0
git push origin v1.0.0
```

1. **Desktop Matrix Build:** Compiles Windows `.exe/.msi`, macOS `.dmg`, and Linux `.AppImage`.
2. **Android APK Build:** Compiles `aura-android.apk` with Java 17 and Android SDK.
3. **Automated Publishing:** Uploads all built artifacts directly as downloadable assets to the GitHub Release.

---

## 🔒 Security & Privacy

- **No Sensitive Files in Git:** Environment variables (`.env`), private signing keys (`.keystore`, `.jks`), local databases (`dev.db`), and personal notes are permanently excluded via `.gitignore`.
- All credentials should be configured using local environment files based on [`.env.example`](.env.example).
- See [`SECURITY.md`](docs/SECURITY.md) for vulnerability disclosure details.

---

## 📄 License

MIT © [AURA Team](LICENSE)
