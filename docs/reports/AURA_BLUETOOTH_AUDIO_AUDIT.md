# AURA Mobile — Bluetooth Audio Pipeline Architecture Audit

## Executive Summary
This document provides a forensic engineering audit of the complete audio pipeline in AURA Mobile, tracing audio flow from cloud provider ingestion to Android's native audio architecture, Media3 ExoPlayer, AudioFlinger mixer, hardware audio effects, and Bluetooth transmission to connected wireless earbuds.

---

## 1. End-to-End Audio Signal Path

The signal chain in AURA Mobile traverses six distinct architectural domains:

```
[ Domain 1: Ingestion & Delivery ]
Online Provider (JioSaavn / iTunes / R2 Vault)
  │ (Encrypted CDN stream / Static byte range)
  ▼
Local Loopback Server (http://127.0.0.1:4000)
  │ (AES-128 decryption / Range headers)
  ▼
[ Domain 2: Media3 ExoPlayer Demuxing & Decoding ]
Media3 DefaultHttpDataSource -> DefaultLoadControl
  │ (Compressed bitstream: AAC-LC in MP4, MP3, or FLAC)
  ▼
MediaCodec Platform Decoder (c2.android.aac.decoder / c2.android.flac.decoder)
  │ (Decoded Linear PCM: 16-bit / 24-bit, 44.1kHz or 96kHz, stereo)
  ▼
[ Domain 3: Android Audio Sink & Session ]
Media3 AudioTrack AudioSink
  │ (AudioAttributes: CONTENT_TYPE_MUSIC, USAGE_MEDIA)
  ▼
AudioSession (#sessionId)
  │ (Hardware HAL Hook)
  ▼
[ Domain 4: Hardware Audio Effects HAL ]
AuraAudioEffectsManager (Attached to #sessionId)
  ├── Android HAL Equalizer (1000 priority)
  ├── BassBoost (Biquad low-frequency shelving)
  ├── Virtualizer (Headphone spatial filter)
  └── LoudnessEnhancer (Preamp gain stage in mB)
  ▼
[ Domain 5: Android System AudioServer & AudioFlinger ]
AudioFlinger FastMixer / MixerThread
  │ (Sample rate conversion: e.g. 44.1kHz -> 48kHz or 96kHz passthrough)
  │ (Bit depth truncation / dither: 24-bit -> 16-bit if sink requires)
  ▼
[ Domain 6: Bluetooth Audio Stack (A2DP / LE Audio) ]
Bluetooth A2DP Stack (libbluetooth / bluetooth.default.so)
  │ (A2DP Encoder: SBC / AAC / aptX / aptX HD / LDAC / LC3)
  ▼
Bluetooth Controller (Qualcomm WCN39xx / FastConnect RF)
  │ (2.4GHz GFSK / π/4-DQPSK / 8DPSK RF packets)
  ▼
Bluetooth Wireless Earbuds (AirPods / Sony WF-1000XM5 / Galaxy Buds / OnePlus Buds)
  │ (Bluetooth baseband receiver -> Decompressor DSP -> DAC -> Amp -> Drivers)
  ▼
Acoustic Output
```

---

## 2. Forensic Domain Breakdown & Observed Limitations

### Domain 1: Source Material & Ingestion
- **JioSaavn Online Stream**:
  - Container: ISO Base Media File Format (`.mp4` / `.m4a`).
  - Audio Format: AAC-LC (MPEG-4 Audio, Object Type 2).
  - Maximum Authentic Bitrate: 320 kbps (Joint Stereo, 44.1 kHz).
  - Standard Bitrate: 160 kbps or 96 kbps.
  - *Limitation*: No online provider delivers FLAC or uncompressed PCM for mainstream streaming catalogue. Requesting "Lossless" on an online stream cannot produce a FLAC bitstream without inventing data.
- **Apple iTunes Online Preview**:
  - Container: QuickTime / MP4.
  - Audio Format: AAC-LC, fixed 256 kbps, 44.1 kHz.
  - *Limitation*: Fixed bitrate preview; no adaptive multi-bitrate tiers available.
- **Local Audio Vault / R2 Storage**:
  - Format: Free Lossless Audio Codec (FLAC), WAV, or MP3.
  - Resolution: 16-bit/44.1kHz up to 24-bit/96kHz or 24-bit/192kHz.
  - *Advantage*: Bit-perfect source bitstream.

### Domain 2: Media3 ExoPlayer Decoding
- ExoPlayer relies on Android's `MediaCodec` architecture.
- For AAC, it uses hardware accelerated decoders (`c2.qti.aac.decoder`) or standard platform software fallbacks (`c2.android.aac.decoder`).
- Output format from `MediaCodec` is **always uncompressed Linear PCM**.
- AAC at 320 kbps decodes into ~1411 kbps 16-bit 44.1kHz Linear PCM.
- FLAC 24-bit/96kHz decodes into ~4608 kbps 24-bit/96kHz Linear PCM.

### Domain 3: Android AudioTrack Sink & Routing
- Configured in `AuraPlaybackService.java`:
  - `AudioAttributes`: `CONTENT_TYPE_MUSIC`, `USAGE_MEDIA`.
  - `C.WAKE_MODE_NETWORK` for background resilience.
  - `handleAudioBecomingNoisy(true)` to pause on earbud disconnect.
- **Resampling Behaviour**:
  - Android AudioFlinger standard mixing frequency is 48 kHz on virtually all Qualcomm and modern Android architectures.
  - When playing a 44.1 kHz source stream (standard for CD and AAC), AudioFlinger resamples from 44.1 kHz to 48.0 kHz using Android's polyphase bandlimited sinc resampler.
  - When playing 96 kHz high-resolution PCM over a sink supporting 96 kHz (such as LDAC at 96 kHz or USB DAC), AudioFlinger preserves the native 96 kHz clock.

### Domain 4: Hardware Audio Effects HAL
- Implemented in `AuraAudioEffectsManager.java`:
  - Hardware effects attach directly to the ExoPlayer `audioSessionId`.
  - When enabled, audio data flows through Android's `AudioEffect` processing chain in the HAL.
  - **Headroom & Clipping Risk**: A +12 dB boost on a 10-band EQ on a 0 dBFS normalized track will cause digital clipping in 16-bit integer PCM unless preamp headroom compensation or a limiter is active. `LoudnessEnhancer` currently allows positive preamp gain up to +12 dB.

### Domain 5: Bluetooth Stack & Earbud Codec Realities
- **The Physics of Bluetooth Audio**:
  - Bluetooth A2DP transmits compressed audio frames over the 2.4 GHz radio band.
  - **Bluetooth is a secondary compression stage**:
    When playing an online 320 kbps AAC stream to AAC Bluetooth earbuds:
    `320k AAC (Source) -> Decoded to 1411k PCM -> Filtered by EQ -> Re-encoded to 256k AAC -> Earbuds decode to PCM -> DAC`.
    This constitutes a **lossy-to-lossy transcode**.
  - When playing a 24-bit 96kHz FLAC file to Sony LDAC earbuds:
    `4608k PCM (Source) -> Filtered by EQ -> Encoded to 990k LDAC (24-bit/96kHz) -> Earbuds decode to 24-bit/96kHz PCM -> DAC`.
  - **Supported Bluetooth Codec Profiles on Realme C67 (Snapdragon 685)**:
    - **SBC** (Low Complexity Subband Coding): Universal fallback. 328 kbps Joint Stereo, 44.1/48kHz.
    - **AAC** (Advanced Audio Coding): Standard for Apple AirPods, Beats, and most budget/mid-range earbuds. 256–320 kbps, 44.1/48kHz.
    - **Qualcomm aptX**: Low latency, fixed 4:1 compression. 352 kbps, 16-bit 44.1/48kHz.
    - **Qualcomm aptX HD**: High-definition. 576 kbps, 24-bit 48kHz.
    - **Sony LDAC**: Hi-Res Audio Wireless certified. Adaptive bitrate (330 / 660 / 990 kbps), up to 24-bit 96kHz.
    - **LC3** (Low Complexity Communication Codec): Bluetooth Low Energy (LE) Audio standard. Requires earbuds and phone support.

---

## 3. Discovered Architectural Gaps

1. **Static UI Hardcoding**:
   `AudioQualityPanel.tsx` currently displays static strings:
   `Audio Sink: Media3 AudioTrack (48kHz PCM)` and `Output Routing: Internal Speaker / Wired Headset`.
   It does not query the real-time `AudioDeviceInfo`, Bluetooth connection state, or negotiated Bluetooth codec.
2. **Missing Real-Time Route Change Listener**:
   If a user connects or disconnects Bluetooth earbuds during playback, the UI does not adapt dynamically, and audio routing diagnostics remain unupdated.
3. **No Active Bluetooth Codec Inspection**:
   Neither `AuraExoPlayerPlugin.java` nor JavaScript inspects `BluetoothA2dp` codec status (`getCodecStatus()`) or `AudioDeviceInfo.TYPE_BLUETOOTH_A2DP`.
4. **Equalizer Headroom Safety**:
   Equalizer band adjustments do not automatically apply inverse preamp gain (headroom compensation) to prevent digital inter-sample clipping on high-level tracks.

---

## 4. Remediation Principles

1. **Source Authenticity**: Never misrepresent lossy AAC or MP3 as lossless FLAC.
2. **Complete Path Transparency**: Report Source Codec, Decoded Engine PCM, and Bluetooth Transmission Codec as three distinct metrics.
3. **Hardware Truthfulness**: If Bluetooth codec information is unavailable from the OEM Android layer, label it as `[UNAVAILABLE]` rather than fabricating a guess.
4. **Resilience**: Bluetooth route changes must seamlessly update diagnostics without stalling ExoPlayer playback or triggering track skips.

