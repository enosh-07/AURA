# AURA MOBILE — SECURITY & COMPLIANCE SPECIFICATION

**Document Reference:** `AURA_SECURITY_REQUIREMENTS.md`  
**Classification:** Security Architecture & Threat Model Specification  
**Compliance Standards:** OWASP Mobile Application Security (MASVS), Android 14 Security Hardening  
**Verification Suite:** `tests/securityRemediation.test.ts` (100% PASS)  

---

## 1. THREAT MODEL & TRUST BOUNDARIES

```mermaid
flowchart TD
    subgraph UNTRUSTED_SURFACE["Untrusted Remote Surface"]
        ExternalWeb["Malicious Third-Party Websites"]
        RogueLAN["Untrusted LAN Devices (Public Wi-Fi)"]
        MaliciousApp["Malicious Android Apps on Device"]
    end

    subgraph TRUST_BOUNDARY["AURA Security Trust Boundary"]
        subgraph ANDROID_APP["AURA Android Application (com.aura.app)"]
            WebView["Capacitor WebView (Isolated Origins)"]
            LoopbackToken["Secret X-Aura-Loopback-Token (InMemory)"]
            NativeBridge["Native Capacitor Bridge"]
            EmbeddedServer["AuraEmbeddedServer.java (127.0.0.1 Only)"]
            AppSandbox["Private App Sandbox (/data/user/0/com.aura.app)"]
        end
    end

    subgraph CLOUD_INFRA["Authorized Cloud Infrastructure"]
        SupabaseCloud["Supabase PostgreSQL (Enforced RLS)"]
        OfficialCDNs["JioSaavn & Apple Music CDNs (HTTPS Only)"]
    end

    ExternalWeb -.->|"BLOCKED by Sec-Fetch-Site & Origin Filter"| EmbeddedServer
    RogueLAN -.->|"BLOCKED: Server bound strictly to 127.0.0.1"| EmbeddedServer
    MaliciousApp -.->|"BLOCKED by Android Linux Sandbox & Token"| AppSandbox
    WebView <-->|"Secure Bridge IPC"| NativeBridge
    NativeBridge <-->|"Local Token-Gated REST"| EmbeddedServer
    WebView <-->|"HTTPS Bearer Auth"| SupabaseCloud
    EmbeddedServer -->|"HTTPS Stream Requests"| OfficialCDNs
```

---

## 2. SECURITY CONTROLS & ARCHITECTURAL INVARIANTS

### Control 1: Loopback Server Origin & CSRF Defense
Because Android WebView apps running a local server on `127.0.0.1:4000` could theoretically be queried by malicious scripts running in the user's mobile Chrome browser, `AuraEmbeddedServer.java` implements three compounding defenses:
1. **Dynamic Origin Whitelist:** Only requests originating from `http://localhost`, `capacitor://localhost`, and `http://127.0.0.1` are accepted. Wildcard `Access-Control-Allow-Origin: *` is strictly forbidden.
2. **`Sec-Fetch-Site` Rejection:** Any browser request carrying `Sec-Fetch-Site: cross-site` is immediately rejected with `HTTP 403 Forbidden`.
3. **Constant-Time Loopback Token Validation:** Sensitive write endpoints require header `X-Aura-Loopback-Token`. Validation uses `MessageDigest.isEqual()` to prevent timing side-channel attacks.

### Control 2: Android Network Security Configuration (`network_security_config.xml`)
- **Global Cleartext Disabled:** `<base-config cleartextTrafficPermitted="false">`.
- **System CA Enforcement:** Trust anchors contain strictly `<certificates src="system" />`. User-installed CAs (which could enable proxy interception) are restricted solely to `<debug-overrides>`.
- **Narrow Local Cleartext:** Cleartext traffic is exclusively permitted for `127.0.0.1`, `localhost`, and `10.0.2.2` (Android emulator loopback).

### Control 3: Credential Isolation & LAN Leakage Prevention
- In [`apiClient.ts`](file:///c:/Users/benos/Desktop/AURA/android/src/services/apiClient.ts), Supabase cloud JWT bearer tokens are strictly isolated.
- The client verifies the target URL hostname before attaching `Authorization: Bearer <token>`.
- Transmission of cloud credentials over unencrypted LAN IP addresses (`192.168.x.x`, `10.x.x.x`) is unconditionally blocked in code.

### Control 4: Android Manifest Hardening
In [`AndroidManifest.xml`](file:///c:/Users/benos/Desktop/AURA/android/android/app/src/main/AndroidManifest.xml):
- `android:allowBackup="false"`: Disables ADB backup extraction of user database files.
- `android:dataExtractionRules="@xml/data_extraction_rules"`: Enforces strict device-to-device migration rules.
- `android:usesCleartextTraffic`: Removed from `<application>` tag, enforcing system configuration.

### Control 5: Deep Links & OAuth State Verification
- Deep links matching `aura://auth/callback` verify a cryptographic `state` parameter generated prior to OAuth dispatch.
- State tokens are single-use (`validateAndConsumeOAuthState`) with a 5-minute expiration window to prevent OAuth CSRF injection.

---

## 3. AUDIT & VULNERABILITY REGISTER SUMMARY

| Security Audit ID | Category | Threat Vector | Implemented Mitigation | Verification |
|---|---|---|---|---|
| **SEC-001** | Local IPC | Malicious browser querying loopback port 4000 | Origin whitelist + `Sec-Fetch-Site` + `X-Aura-Loopback-Token` | `securityRemediation.test.ts` (PASS) |
| **SEC-002** | Network | Cleartext traffic and user proxy sniffing | `network_security_config.xml` disabling cleartext & user CAs | Verified XML source |
| **SEC-003** | Storage | ADB backup extracting local SQLite database | `android:allowBackup="false"` | Verified Manifest |
| **SEC-004** | Auth | Leaking cloud JWTs over unencrypted Wi-Fi LAN | Target host URL filtering in `apiClient.ts` | `securityRemediation.test.ts` (PASS) |
| **SEC-005** | OAuth | Cross-Site Request Forgery via deep link | Monotonic PKCE state validation and consumption | `googleAuthOAuthFlow.test.ts` (PASS) |
