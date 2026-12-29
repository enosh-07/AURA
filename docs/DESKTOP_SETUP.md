# AURA Desktop — Setup & Build Guide

AURA Desktop is a high-performance, studio-grade music player built on **Tauri v2 (Rust)**, **React 18**, **TypeScript**, and an embedded **Node.js runtime** with a persistent local SQLite database.

---

## 1. Prerequisites

Ensure you have the following installed on your system:

| Dependency | Minimum Version | Notes |
| :--- | :--- | :--- |
| **Node.js** | `>= 20.0.0` | Node 20 or 22 LTS recommended |
| **Rust & Cargo** | `>= 1.77.0` | Required for compiling Tauri desktop shell |
| **C++ Build Tools** | VS Build Tools 2022 | Windows only (MSVC compiler & C++ workload) |
| **WebView2** | Evergreen | Preinstalled on modern Windows 10/11 |

---

## 2. Quick Start Development

Navigate to the `desktop/` directory:

```bash
cd desktop
npm install
npm --prefix backend install
```

### Launch Development Environment:

```bash
# 1-Click Launch (starts both Vite frontend and embedded backend in Tauri)
npm run tauri:dev
```

Alternatively, use the Windows launcher:
```cmd
LAUNCH-AURA.bat
```

Or run frontend and backend independently:
```bash
# Terminal 1: Backend service (Port 4000)
npm --prefix backend run dev

# Terminal 2: Vite Frontend (Port 3000)
npm run dev
```

---

## 3. Production Desktop Build

To compile the production desktop application:

```bash
cd desktop

# 1. Compile React frontend and stage embedded backend & Node runtime
npm run build:all

# 2. Compile Rust desktop executable and generate installer
npm run tauri:build
```

The resulting standalone installers will be located in:
`desktop/src-tauri/target/release/bundle/`
- **Windows:** `.msi` and `.exe` (NSIS installer)
- **macOS:** `.dmg` and `.app`
- **Linux:** `.AppImage` and `.deb`

---

## 4. Key Architecture Highlights

- **Embedded Supervisor:** When the desktop app starts, `src-tauri/src/lib.rs` verifies backend health on `http://127.0.0.1:4000/api/v1/health`. If absent, it automatically spawns the embedded backend process in the background.
- **Windows SMTC:** System Media Transport Controls are natively managed in Rust, allowing media keys, hardware volume knobs, and Windows notifications to control playback.
- **10-Band EQ & DSP:** Runs via the Web Audio API with zero audio latency.
