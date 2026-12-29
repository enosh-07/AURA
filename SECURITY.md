# AURA Security & Privacy Policy

## 1. Supported Versions

Security updates and vulnerability patches are actively maintained for the following versions of AURA:

| Version | Supported          |
| ------- | ------------------ |
| 2.0.x   | :white_check_mark: |
| < 2.0.0 | :x:                |

---

## 2. Reporting a Vulnerability

We take the security of AURA and the privacy of our users very seriously. If you discover a security vulnerability, we request that you report it responsibly.

**Please DO NOT open a public issue on GitHub.**

Instead, please submit your vulnerability report privately via GitHub Security Advisories or by emailing our security team at:
- **Email:** `security@aura-music.org` (or directly via repository maintainer contact)

### What to Include in Your Report:
1. **Description:** Clear explanation of the vulnerability and its potential impact.
2. **Steps to Reproduce:** Exact sequence of steps, test scripts, or proof of concept (PoC).
3. **Environment:** Operating system (Windows / macOS / Linux), AURA app version, and desktop runtime.
4. **Proposed Mitigation:** Any recommendations on how to fix or mitigate the issue.

### Our Response Commitment:
- Initial response acknowledgment within 48 hours.
- Status update and validation within 5 business days.
- Coordinated disclosure timeline (typically 30 to 90 days depending on complexity) after a patch is validated and deployed.

---

## 3. Architecture & Threat Model

AURA is engineered with defense-in-depth principles:

### A. Desktop Runtime & Tauri Boundary
- **Content Security Policy (CSP):** Restricts script execution to local desktop assets and prevents execution of untrusted remote web content.
- **IPC Isolation:** Minimal native capability surface. Unrestricted shell commands and arbitrary filesystem access are disabled by default.
- **External Links:** All external URLs are opened strictly via validated external browser mechanisms, never inside privileged web contexts.

### B. Local Backend Isolation
- **Loopback Binding:** The local Node.js / Express backend binds strictly to `127.0.0.1` (loopback only). It never listens on `0.0.0.0` or public LAN/Wi-Fi interfaces.
- **Host Header Validation:** Incoming requests are validated against `localhost`, `127.0.0.1`, and `tauri.localhost` to prevent DNS Rebinding attacks.
- **Strict CORS:** Enforces origin checks against legitimate Tauri desktop origins (`tauri://localhost`, `http://localhost:3000`, `http://127.0.0.1:3000`). Arbitrary browser origins are blocked.

### C. Filesystem & Storage Protection
- **Path Traversal Prevention:** Storage keys are strictly validated with alphanumeric patterns and verified against canonical storage root paths using `path.resolve` and boundary containment checks (`targetPath.startsWith(baseDir)`). Direct `../` directory traversals are rejected with `400 Bad Request`.
- **Bucket Boundaries:** Filesystem access is locked to authorized buckets (`audio`, `artwork`).

### D. Audio Stream Proxy & SSRF Defense
- **Upstream CDN Whitelist:** The audio streaming pipeline validates upstream media URLs against verified HTTPS content distribution networks (`*.saavncdn.com`, `*.akamaized.net`, `*.mzstatic.com`, `*.audius.co`). Arbitrary URLs and internal network endpoints are blocked.
- **Zombie Stream Prevention:** Streaming loops monitor client connection disconnects (`req.on('close')`) and immediately cancel upstream chunk readers to prevent memory leaks and duplicate egress traffic.

### E. Error Masking & Secret Redaction
- Production errors return sanitized JSON responses without raw database details or stack traces.
- Sensitive credentials (`token`, `password`, `key`, `secret`, `authorization`) are automatically redacted from all application logs and error diagnostics.

---

## 4. Privacy by Default

- **Zero External Telemetry:** AURA does not track, collect, or broadcast user listening history, search terms, or device telemetry to central servers.
- **Local Storage Boundary:** All playlists, favorites, equalizer presets, and imported local track metadata are saved locally on the user's machine (SQLite / localStorage).
- **Network Egress Transparency:** Network activity is strictly limited to user-requested searches, metadata fetches, and authorized audio streaming.

---

## 5. Secret Management

- **No Secrets in Frontend:** API keys, database credentials, and signing secrets are never bundled into frontend assets, React code, or distributed client binaries.
- **Environment Variables:** All backend configurations rely on environment variables (`.env`).
- **Safe Placeholders:** Version control contains only `.env.example` with sanitized placeholders. Real credentials must never be committed to Git.
