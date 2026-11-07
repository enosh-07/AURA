# AURA Mobile — Source Quality & Stream Resolution Verification

## Executive Summary
This document establishes the source verification specification for AURA Mobile. It defines how user streaming preferences map to real-world audio sources, audits stream resolution logic, and mandates strict truth-in-audio labelling.

---

## 1. Quality Tier Architecture & Provider Capability Matrix

| AURA Quality Tier | Nominal Profile | Authentic Provider Capability | Genuine Formats | Truthful Reporting Label |
| :--- | :--- | :--- | :--- | :--- |
| **AURA Standard (Data Saver)** | 96 – 160 kbps | Available across all online streams & local files | AAC in M4A container (96 / 160 kbps), MP3 (128 kbps) | `AAC 160 kbps (Data Saver)` |
| **AURA High (Max Stream)** | 256 – 320 kbps | JioSaavn maximum authentic stream (`_320.mp4`), iTunes fixed preview (256 kbps) | AAC-LC (320 kbps / 256 kbps) | `AAC 320 kbps (High Quality)` |
| **AURA Lossless** | 16-bit / 44.1 kHz (~1411 kbps) | **Local Audio Vault & R2 Cloud Vault ONLY**. Not provided by online streaming APIs. | Free Lossless Audio Codec (FLAC), Apple Lossless (ALAC), Linear PCM WAV | `FLAC 16-bit / 44.1 kHz (Lossless)` |
| **AURA Hi-Res Lossless** | 24-bit / 96 kHz+ (~4608 kbps) | **Local Audio Vault & Master R2 Vault ONLY**. | Studio Master FLAC (24-bit / 96 kHz or 192 kHz) | `Hi-Res FLAC 24-bit / 96 kHz (Studio Master)` |

---

## 2. Stream Resolution Lifecycle (`streamResolver.service.ts` & `AudioEngine.ts`)

```mermaid
flowchart TD
    Start([User Selects Track]) --> CheckSource{Source Type?}
    
    CheckSource -->|Local File / R2 Vault| CheckLocalFormat{Format on Disk?}
    CheckLocalFormat -->|FLAC / WAV 24-bit| DeliverHiRes[Deliver 24-bit Hi-Res FLAC Source]
    CheckLocalFormat -->|FLAC 16-bit| DeliverLossless[Deliver 16-bit CD-Quality FLAC Source]
    CheckLocalFormat -->|MP3 / AAC| DeliverLocalCompressed[Deliver Local MP3/AAC Source]
    
    CheckSource -->|Online Streaming Provider| CheckPreference{User Streaming Preference?}
    CheckPreference -->|STANDARD| Select160[Select Authentic 160 kbps AAC Stream]
    CheckPreference -->|HIGH| Select320[Select Authentic 320 kbps AAC Stream]
    CheckPreference -->|LOSSLESS or HI_RES| EvaluateLosslessAvailability{Genuine Lossless Available?}
    
    EvaluateLosslessAvailability -->|No - Online Stream Only| FallbackHigh[Step down to Maximum Authentic 320 kbps AAC]
    FallbackHigh --> RecordFallback[Report Fallback: 'Lossless is not supplied by online provider']
    
    DeliverHiRes --> EngineLoad[AudioEngine.playTrack with Verified Metadata]
    DeliverLossless --> EngineLoad
    DeliverLocalCompressed --> EngineLoad
    Select160 --> EngineLoad
    Select320 --> EngineLoad
    RecordFallback --> EngineLoad
```

---

## 3. Strict Truth-in-Audio Verification Rules

1. **No Synthetic Upscaling**:
   Converting an online 160 kbps or 320 kbps AAC file into a `.flac` container and branding it "Lossless" is prohibited. A stream is only labeled `GENUINE LOSSLESS` if the source bitstream is verified bit-perfect from the master recording.
2. **Deterministic Fallback Transparency**:
   When a user with `LOSSLESS` preference plays an online catalogue track (e.g., from JioSaavn), the engine must:
   - Deliver the best authentic stream (320 kbps AAC).
   - Set `isQualitySupported = false`.
   - Set `unsupportedReason = 'Lossless (FLAC) is not supplied by the online provider for this track. Streamed at maximum authentic 320 kbps AAC.'`.
   - Update UI with a clear, non-intrusive notification explaining the provider boundary.
3. **Verified vs Estimated Metadata**:
   - **Bitrate**: Tagged `[VERIFIED]` when read from Media3 decoder format headers; tagged `[ESTIMATED]` if derived from file size and duration.
   - **Sample Rate**: Tagged `[VERIFIED]` from active `Format.sampleRate`.
   - **Bit Depth**: Tagged `[VERIFIED]` for lossless integer PCM (16-bit or 24-bit); tagged `[N/A LOSSY]` for perceptual lossy codecs (AAC/MP3) which do not possess an integer bit depth.

