# AURA MOBILE — AUDIO QUALITY & DSP ARCHITECTURE

**Document Reference:** `AURA_AUDIO_QUALITY_ARCHITECTURE.md`  
**Classification:** Audio Engineering & DSP Specification  
**Subsystems:** Audio Quality Engine, Native ExoPlayer Telemetry, Hardware AudioFx HAL, Audio Lab  
**Target Hardware:** Qualcomm / MediaTek Audio HAL (Android 14 API 34)  

---

## 1. QUALITY TIERS & SPECIFICATIONS

AURA enforces strict truthfulness in audio quality reporting. **The application never claims lossless, bit-perfect, or Hi-Res playback without cryptographic or decoder-level proof.**

```
+----------------------------------------------------------------------------------------------------+
|                                    AUDIO QUALITY TIERS                                             |
|                                                                                                    |
|  * LOW (Data Saver)  : 96 kbps AAC / 64 kbps Opus | ~0.7 MB / min | Low-bandwidth mobile networks  |
|  * STANDARD          : 160 kbps AAC / MP3         | ~1.2 MB / min | Balanced mobile streaming      |
|  * HIGH              : 320 kbps AAC (CBR/VBR)     | ~2.4 MB / min | Studio master lossy streaming  |
|  * LOSSLESS          : 16-bit / 44.1 kHz FLAC     | ~5.5 MB / min | CD quality (1411 kbps PCM)     |
|  * HI-RES LOSSLESS   : 24-bit / 96-192 kHz FLAC   | ~18 MB / min  | Studio master high-resolution  |
|  * AUTO (Adaptive)   : Dynamically adapts tier based on real-time network latency and buffer health|
+----------------------------------------------------------------------------------------------------+
```

---

## 2. DECODER TELEMETRY & TRUTH-IN-STREAMING VERIFICATION

```mermaid
flowchart LR
    StreamSource["Audio Stream (CDN / Storage)"] --> ExoPlayer["AndroidX Media3 ExoPlayer"]
    ExoPlayer --> TracksListener["Player.Listener.onTracksChanged"]
    TracksListener --> FormatInspector["AuraPlaybackService.extractAndNotifyAudioFormat()"]
    
    subgraph TELEMETRY["Live Decoder Format Inspection"]
        SampleMime["sampleMimeType (e.g. audio/mp4a-latm, audio/flac)"]
        Codecs["codecs (e.g. mp4a.40.2, flac)"]
        Bitrate["bitrate (e.g. 320000 -> 320 kbps)"]
        SampleRate["sampleRate (e.g. 44100 Hz, 96000 Hz)"]
        ChannelCount["channelCount (2 = Stereo, 6 = 5.1 Surround)"]
    end

    FormatInspector --> TELEMETRY
    TELEMETRY --> NativeBridge["AuraExoPlayerPlugin.notifyAudioFormatChanged()"]
    NativeBridge --> ReactStore["useAudioStore.setState({ liveStreamFormat, actualDeliveredQuality })"]
    ReactStore --> QualityBadge["AudioQualityPanel.tsx (Verified Quality Badge)"]
```

### Telemetry Contract Rules:
1. If the provider only supplies a 160kbps AAC stream, the UI badge strictly displays `AAC 160 kbps` even if the user selected `LOSSLESS`.
2. The badge indicates `Downscaled from LOSSLESS (Provider Limited)` to ensure the user knows why higher quality was not delivered.
3. FLAC masters are strictly verified via `sampleMimeType === 'audio/flac'`.

---

## 3. HARDWARE AUDIO EFFECTS PIPELINE (`AuraAudioEffectsManager.java`)

```mermaid
flowchart LR
    ExoPlayerAudio["ExoPlayer AudioTrack (audioSessionId)"] --> AudioHAL["Android Audio HAL"]
    
    subgraph DSP_CHAIN["Native Android AudioEffect Subsystem"]
        Equalizer["Equalizer (10 ISO Bands)"]
        BassBoost["BassBoost (0 - 1000‰)"]
        Virtualizer["Virtualizer (Spatializer Matrix)"]
        Loudness["LoudnessEnhancer (+/- 12dB Preamp)"]
    end

    AudioHAL <--> Equalizer
    AudioHAL <--> BassBoost
    AudioHAL <--> Virtualizer
    AudioHAL <--> Loudness
```

### 3.1 10-Band ISO Standard Equalizer
Attached directly to ExoPlayer's active `audioSessionId`:
- **ISO Standard Frequencies:** `[32Hz, 64Hz, 125Hz, 250Hz, 500Hz, 1000Hz, 2000Hz, 4000Hz, 8000Hz, 16000Hz]`.
- **Gain Range:** `-12 dB to +12 dB` with millibel conversion (`gainMb = Math.round(gainDb * 100)`).
- **Session Recreation Resilience:** Band gains and preset configurations are stored in memory and re-applied automatically whenever ExoPlayer re-creates its `AudioTrack` across track transitions.

### 3.2 Genuine Bit-Perfect Hardware Bypass ("Original" Preset)
When a user selects the "Original" or "Flat Studio Reference" preset:
- `equalizer.setEnabled(false)` is explicitly dispatched to the Android Audio HAL.
- `bassBoost.setEnabled(false)` and `virtualizer.setEnabled(false)` are triggered.
- All digital audio samples pass unaltered directly to the DAC hardware, guaranteeing 100% bit-perfect audio delivery.

---

## 4. EQUALIZER PRESET CURVES

| Preset Name | Target Sonic Profile | Gain Adjustments (32Hz -> 16kHz) |
|---|---|---|
| **Flat Studio Reference**| Unaltered reference curve | `[0, 0, 0, 0, 0, 0, 0, 0, 0, 0]` dB (Bypassed) |
| **Bass Boost** | Deep sub-bass emphasis | `[+6, +5, +4, +2, 0, 0, 0, 0, 0, 0]` dB |
| **Vocal Clarity** | Intelligibility & voice forward | `[-2, -1, 0, +2, +4, +4, +3, +1, 0, 0]` dB |
| **Club / EDM** | Punchy sub-bass & crisp highs | `[+5, +4, +2, 0, -1, +1, +2, +3, +4, +4]` dB |
| **Acoustic / Live** | Warm mids & spacious treble | `[+2, +1, +1, +1, +2, +2, +3, +3, +2, +1]` dB |
| **Electronic Punch** | V-shaped modern curve | `[+6, +4, +1, -1, -2, 0, +2, +4, +5, +6]` dB |

---

## 5. REAL-TIME DATA USAGE REPORTING

The Audio Engine continuously monitors byte consumption across streaming sessions:
- `DataUsageReport.sessionBytesStreamed`: Sum of all network bytes received.
- `DataUsageReport.estimatedMegabytes`: Formatted MB metric displayed in the Audio Quality Panel.
- `DataUsageReport.averageBitrateKbps`: Live calculation of effective streaming throughput.
- User can toggle "Data Saver" mode to lock quality to `LOW` (96k), saving up to 70% mobile bandwidth.
