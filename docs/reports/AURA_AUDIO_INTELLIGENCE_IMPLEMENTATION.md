# AURA Mobile — Audio Intelligence & Diagnostics Implementation Specification

## Executive Summary
This document specifies the technical design for the AURA Audio Intelligence Diagnostics System. It establishes the schema, source provenance, classification standards, and presentation hierarchy for real-time audio pipeline telemetry.

---

## 1. Provenance & Reliability Classification

Every field in the diagnostics panel must carry one of four strict reliability tags:

| Classification | Definition | Example Fields |
| :--- | :--- | :--- |
| **`[VERIFIED]`** | Read directly from Android MediaCodec headers, Media3 Track format, or Bluetooth stack status. | Source Codec, Sample Rate, Output Channels, Active Bluetooth Route. |
| **`[ESTIMATED]`** | Derived via calculation from file size, nominal container properties, or standard profile assumptions. | Variable Bitrate on fragmented streams, non-lossless bit depth. |
| **`[PROVIDER LIMITED]`** | Feature requested by user but capped by the streaming provider's content distribution rules. | Fallback from Lossless to 320k AAC on online catalogue tracks. |
| **`[UNAVAILABLE]`** | Hardware or OEM permission restricts access to the underlying metric. | Bluetooth Codec on restricted OEM ROMs without privileged Bluetooth access. |

---

## 2. Telemetry Schema Specification (`AudioIntelligenceReport`)

```typescript
export interface AudioIntelligenceReport {
  // 1. User & Source Profile
  requestedTier: QualityPreference;
  sourceType: 'online_stream' | 'local_vault' | 'preview_stream' | 'r2_cloud';
  sourceCodec: string;            // e.g. "AAC-LC", "FLAC", "MP3"
  sourceCodecStatus: 'VERIFIED' | 'ESTIMATED';
  sourceBitrateKbps: number;      // e.g. 320, 160, 1411, 4608
  sourceBitrateStatus: 'VERIFIED' | 'ESTIMATED';
  sourceSampleRateHz: number;     // e.g. 44100, 48000, 96000
  sourceSampleRateStatus: 'VERIFIED' | 'ESTIMATED';
  sourceBitDepth: number | null;  // 16, 24, null for lossy
  sourceBitDepthStatus: 'VERIFIED' | 'N/A LOSSY';
  channelCount: number;           // 2 (Stereo), 6 (5.1), etc.

  // 2. Playback Engine & Decoder
  decoderName: string;            // e.g. "c2.qti.aac.decoder", "Media3 FLAC"
  pcmOutputEncoding: string;      // e.g. "16-bit Signed Linear PCM", "24-bit Float"
  engineSampleRateHz: number;     // e.g. 44100, 48000
  resamplingActive: boolean;      // true if 44.1k -> 48k conversion occurs
  resamplingDescription?: string;

  // 3. Audio Route & Bluetooth Transmission
  activeOutputRoute: 'BLUETOOTH_A2DP' | 'BLUETOOTH_LE' | 'WIRED_HEADPHONES' | 'USB_DAC' | 'BUILTIN_SPEAKER' | 'UNKNOWN';
  connectedDeviceName: string;    // e.g. "Sony WF-1000XM5", "AirPods Pro", "Phone Speaker"
  bluetoothCodec: 'SBC' | 'AAC' | 'aptX' | 'aptX HD' | 'LDAC' | 'LC3' | 'UNAVAILABLE' | 'NOT_APPLICABLE';
  bluetoothCodecStatus: 'VERIFIED' | 'UNAVAILABLE' | 'NOT_APPLICABLE';
  bluetoothSampleRateHz?: number;
  bluetoothBitsPerSample?: number;

  // 4. DSP & Equalizer State
  dspEnabled: boolean;
  activePresetName: string;
  hardwareAudioSessionId: number;
  headroomAttenuationDb: number;
  effectivePreampDb: number;
}
```

---

## 3. UI Presentation Architecture in `AudioQualityPanel.tsx`

The panel is structured into four intuitive tiers:
1. **Source Tier**: Displays authentic source format and provider capability badge (`[VERIFIED]`).
2. **Decoding & Processing Tier**: Displays the Media3 decoder, PCM format, and live hardware Equalizer status.
3. **Transmission & Output Tier**:
   - When Bluetooth earbuds are connected:
     Displays the earbud model name, route type (`Bluetooth A2DP`), and the negotiated codec (`AAC`, `LDAC`, `aptX`, or `SBC`) with its verified status.
   - When wired or internal speakers are active:
     Displays `Wired / USB Direct Audio` or `Phone Speaker` with `Not Applicable` for Bluetooth.
4. **Transparency & Truthfulness Callout**:
   When playing a 320k AAC track over Bluetooth, the panel explicitly clarifies:
   `"Source stream (320 kbps AAC) is decoded to PCM, processed by Equalizer, and transmitted via <Bluetooth Codec> to your earbuds."`

