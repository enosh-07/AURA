# AURA Android — Setup, Media3 ExoPlayer & APK Build Guide

AURA Android is a native mobile music player powered by **Capacitor 8**, **AndroidX Media3 ExoPlayer 1.5.1**, **React 18**, and an embedded **Java SQLite micro-server**.

---

## 1. Prerequisites

Ensure you have the following installed:

| Tool | Recommended Version | Purpose |
| :--- | :--- | :--- |
| **Node.js** | `>= 20.0.0` | Frontend tooling & Capacitor CLI |
| **Java Development Kit** | OpenJDK 17 | Required for Android Gradle builds |
| **Android Studio / SDK** | SDK Platform 35 / 36 | Android compile SDK and command-line tools |
| **ADB (Android Debug Bridge)**| In platform-tools | Device connection and USB reverse port tunneling |

---

## 2. Media3 ExoPlayer Architecture

Playback on Android bypasses standard HTML5 `<audio>` and uses a native foreground service:

1. **`AuraExoPlayerPlugin.java`:** Capacitor plugin bridge. Exposes `playTrack`, `pause`, `resume`, `seekTo`, `setVolume`, `setPlaybackSpeed`, and `switchQualityTier` to TypeScript.
2. **`AuraPlaybackService.java`:** Android `MediaSessionService`. Keeps ExoPlayer alive in a foreground service with `FOREGROUND_SERVICE_MEDIA_PLAYBACK` permission and full notification lock screen controls.
3. **`AuraEmbeddedServer.java`:** Zero-dependency embedded loopback HTTP micro-server running on `127.0.0.1:4000`. Backed by native Android SQLite (`AuraDatabaseHelper.java`).

---

## 3. Quick Start Development

Navigate to the `android/` directory:

```bash
cd android
npm install
```

### Build & Deploy Directly to Connected Phone over USB:

```cmd
# 1-Click Launch: Automatically detects phone over ADB, reverses ports, and installs latest APK
RUN-ON-PHONE.bat
```

Or step-by-step:
```bash
# 1. Compile TypeScript and build React web assets
npm run mobile:build

# 2. Sync web assets into Android native project
npm run mobile:sync

# 3. Compile Debug APK with Gradle
npm run mobile:apk:debug

# 4. Install onto connected Android phone
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 4. Building the Production Release APK

To build a standalone signed release APK:

```bash
cd android/android

# On Windows:
.\gradlew.bat assembleRelease

# On Linux/macOS:
./gradlew assembleRelease
```

The generated APK will be at:
`android/android/app/build/outputs/apk/release/app-release.apk`

---

## 5. Automated GitHub Releases

Every Git release tag matching `v*` (e.g. `git tag v1.0.0 && git push origin v1.0.0`) triggers the GitHub Actions workflow in `.github/workflows/release.yml`. This automatically:
1. Sets up Java 17 and Android SDK.
2. Compiles the Android debug or release APK.
3. Publishes `aura-android.apk` as a downloadable binary asset directly to the GitHub Release.
