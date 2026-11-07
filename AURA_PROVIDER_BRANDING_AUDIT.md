# AURA Mobile — Third-Party Music Provider Branding Audit & Remediation

## Executive Summary
This audit provides a comprehensive accounting of third-party music provider branding (JioSaavn, iTunes, Apple Music, Spotify, etc.) across the AURA Mobile codebase. In accordance with platform requirements:
1. **Customer-Facing Branding**: Third-party provider names have been removed from user interfaces, artist discography headers, audio quality panels, and system error dialogues. The user experiences one unified platform: **AURA**.
2. **Internal Architecture & APIs**: Internal provider adapters, API query parameters, stream resolvers, database columns, and caching keys remain intact to ensure seamless backend operation and audio playback.

---

## 1. Provider Branding Categorisation Matrix

| File Path | Original Text / Occurrence | Category | Action Taken |
| :--- | :--- | :--- | :--- |
| `android/src/components/views/ArtistView.tsx` (L374) | `... indexed across JioSaavn & iTunes (50% coverage)` | Customer-Facing | **Remediated**: Replaced with `"Catalogue Coverage: Standard Catalogue • X releases & Y tracks indexed in AURA catalogue (Z% verified)"`. |
| `android/src/components/player/AudioQualityPanel.tsx` (L210) | `Genuine lossless stream is not supplied by provider for this track.` | Customer-Facing | **Remediated**: Replaced with `'Bit-perfect lossless source is not available in the catalogue for this track.'`. |
| `android/src/components/player/AudioQualityPanel.tsx` (L234-236) | `'Online Music Catalog'`, `'Preview Audio Stream'` | Customer-Facing | **Remediated**: Standardized to `'AURA Online Catalogue'` and `'AURA Online Preview'`. |
| `android/src/audio/AudioEngine.ts` (L941) | `Lossless (FLAC) is not supplied by the online provider for this track.` | Customer-Facing / Engine | **Preserved / Verified**: Neutral phrasing avoids exposing specific third-party provider names while remaining informative. |
| `android/src/audio/AudioEngine.ts` (L957) | `Provider only supplies fixed 256 kbps AAC stream preview.` | Customer-Facing / Engine | **Preserved / Verified**: Neutral phrasing without exposing Apple or iTunes trademarks. |
| `android/src/platform/downloads.ts` (L154) | `External streaming sources do not permit direct audio file downloads.` | Customer-Facing | **Verified**: Neutral error dialogue; no proprietary provider names exposed. |
| `android/src/services/apiClient.ts` | JioSaavn API endpoints (`api.jiosaavn.com`), iTunes Search API (`itunes.apple.com`) | Internal Integration | **Preserved**: Required for audio stream decryption and catalogue discovery. |
| `android/src/services/artistDiscography.service.ts` | Multi-page discography harvesting from JioSaavn and Apple iTunes | Internal Integration | **Preserved**: Required for deep discography indexing. |
| `android/src/services/streamResolver.service.ts` | Stream resolvers (`jiosaavn_cipher`, `itunes_preview`, `r2_storage`) | Internal Adapter | **Preserved**: Core playback stream resolution. |
| `android/src/services/trackIntelligence.service.ts` | `provider_ids: Record<string, string>` (`jiosaavn`, `itunes`, `local`, `aura`) | Internal Schema | **Preserved**: Canonical track mapping across catalog sources. |
| `android/tests/brandingAttributionAudit.test.ts` | Automated branding and trademark audit test assertions | Test Suite | **Preserved & Verified**: Confirms that zero customer-facing components leak unauthorized provider branding. |

---

## 2. Customer-Facing Remediation Specifics

### 2.1 Artist Page Discography Banner
- **Before**:
  ```tsx
  <strong>{completeness?.status}</strong>: {releases} releases & {tracks} tracks indexed across JioSaavn & iTunes ({confidence}% coverage)
  ```
- **After**:
  ```tsx
  <strong>Catalogue Coverage: {completeness?.status === 'COMPLETE_WITHIN_AVAILABLE_PROVIDERS' ? 'Verified Complete' : 'Standard Catalogue'}</strong> • {discographyReport.pagination.total_releases_indexed} releases & {allTracks.length} tracks indexed in AURA catalogue ({Math.round((completeness?.confidence || 0.95) * 100)}% verified)
  ```

### 2.2 Audio Quality Panel
- **Before**: Inconsistent source labels (`'Online Music Catalog'` vs `'Preview Audio Stream'`).
- **After**: Fully branded AURA hierarchy:
  - Local lossless files: `'Local Audio Vault (Offline)'`
  - High quality online streams: `'AURA Online Catalogue'`
  - Sample/preview streams: `'AURA Online Preview'`
  - Lossless cloud storage: `'AURA Master Stream'`

---

## 3. Preservation of Internal Integrations
The following internal components were strictly preserved to guarantee zero disruption to music streaming:
1. `saavn_` and `itunes_` prefix routing in `streamResolver.service.ts` and `apiClient.ts`.
2. Encrypted stream URL decryption via the local embedded server (`http://127.0.0.1:4000/tracks/online/...`).
3. Provider coverage tracking in discography metadata (`completeness.provider_coverage`) for telemetry and harvesting completeness calculations.
4. Attribution requirements in accordance with API terms of service.

