# AURA Audio Lab — Real DSP Effect Implementation & Audio Engine Audit

## Executive Summary

Prior to this engineering implementation, users selecting presets in AURA Audio Lab experienced little to no audible difference across presets, with only the Bass preset producing a weak effect. This audit documents the structural and native root causes identified across the audio pipeline, tracing the lifecycle from user interface interaction to hardware Digital Signal Processing (DSP) on Android AudioTrack.

---

## 1. Complete Audio Processing Lifecycle Trace

The signal path and command dispatch across AURA Mobile spans the following architectural layers:

```
[UI Tap in AudioLabModal.tsx]
           │
           ▼
[Zustand Store: useAudioLabStore.ts]
           │
           ▼
[AudioEngine.ts (Audio Routing Coordinator)]
           │
           ├───► [Web Audio API (AudioContext)] (Only active for HTML5 fallback)
           │
           ▼
[Capacitor Bridge: NativeExoPlayer (nativeExoPlayer.ts)]
           │
           ▼
[Capacitor Plugin: AuraExoPlayerPlugin.java]
           │
           ▼
[Foreground Service: AuraPlaybackService.java]
           │
           ▼
[AuraAudioEffectsManager.java (Native Audio Effects attached to AudioTrack session)]
           │
   ┌───────┼───────────────────────────┐
   ▼       ▼                           ▼
[Equalizer] [BassBoost]           [Virtualizer]   [LoudnessEnhancer]
 (10 ISO)   (HAL-level)             (Binaural)      (Preamp)
   │       │                           │               │
   └───────┴─────────────┬─────────────┴───────────────┘
                         ▼
             [Android Audio HAL / AudioTrack]
                         │
                         ▼
             [Bluetooth A2DP Stack / Earbuds]
```

---

## 2. Root Cause Analysis

### Root Cause 1: Web Audio vs. Media3 ExoPlayer Pipeline Isolation
* **Finding**: `AudioEngine.ts` maintained dual pipelines: a Web Audio API graph (`BiquadFilterNode`, `StereoPannerNode`, `DynamicsCompressorNode`) and an AndroidX Media3 ExoPlayer instance (`AuraPlaybackService`).
* **Failure**: On Android, audio streams are decoded directly by ExoPlayer into native PCM buffers written to Android's `AudioTrack`. Web Audio nodes are **completely bypassed** during ExoPlayer playback. Modifications made only to Web Audio nodes never reached the listener's earbuds.
* **Remediation**: Native hardware effects (`Equalizer`, `BassBoost`, `Virtualizer`, `LoudnessEnhancer`) attached to `player.getAudioSessionId()` were made the authoritative DSP pipeline for Android playback.

### Root Cause 2: Destructive Race Condition in Native Sync
* **Finding**: In `AudioEngine.ts:syncSettingsToNativePlayer()`, the coordinator executed:
  ```ts
  NativeExoPlayer.setEqualizerBands({ bands: s.bands });
  NativeExoPlayer.setEqualizerPreset({ preset: s.preset }); // OVERWROTE BANDS
  ```
* **Failure**: When `setEqualizerPreset` arrived at `AuraAudioEffectsManager.java`, its internal `setPreset()` method indiscriminately re-initialized `targetBandGainsDb` with hardcoded static curves, immediately discarding the intensity-scaled bands that were dispatched a millisecond earlier.
* **Remediation**: `syncSettingsToNativePlayer()` was restructured so that preset metadata tags are updated without wiping out calibrated bands, and `setEqualizerBands` holds authoritative precedence.

### Root Cause 3: Native Preset Identifier String Mismatch
* **Finding**: In `AuraAudioEffectsManager.java:setPreset()`, preset matching was performed using basic substring checks:
  ```java
  if (lower.contains("flat") || lower.contains("reference")) { ... }
  else if (lower.contains("bass boost") || lower.contains("sub-bass")) { ... }
  else if (lower.contains("treble")) { ... }
  else if (lower.contains("vocal")) { ... }
  else if (lower.contains("rock")) { ... }
  else if (lower.contains("electronic")) { ... }
  else if (lower.contains("audiophile")) { ... }
  ```
* **Failure**:
  1. The UI preset `"Deep Bass"` was not recognized by `"bass boost"` or `"sub-bass"`.
  2. Presets `"Instrument Detail"` and `"Immersive"` had **no branches whatsoever** in Java, silently falling through without altering hardware DSP.
  3. The bypass preset `"Original"` did not match `"flat"` or `"reference"`, leaving previous curves active.
* **Remediation**: Expanded native pattern matching to comprehensively support all 6 presets: `Original`, `AURA Signature`, `Deep Bass`, `Vocal Clarity`, `Instrument Detail`, and `Immersive`.

### Root Cause 4: LoudnessEnhancer IllegalArgumentException Crash
* **Finding**: To compensate for positive EQ gains and prevent digital clipping, `updateHardwarePreamp()` attempted to apply negative target gain:
  ```java
  float effectiveGain = preampGainDb - headroomOffset;
  loudnessEnhancer.setTargetGain((int) Math.round(effectiveGain * 100)); // CRASH on negative!
  ```
* **Failure**: In the Android framework, `android.media.audiofx.LoudnessEnhancer.setTargetGain(int gainmB)` explicitly throws `IllegalArgumentException: targetGain must be positive`. Whenever a user switched to a preset with positive bass or treble gains, `headroomOffset` exceeded `preampGainDb`, producing a negative value that threw an unhandled exception and crashed effect updating.
* **Remediation**: `LoudnessEnhancer` target gain is strictly clamped to `>= 0`. Negative digital headroom attenuation is now achieved by shifting down the baseline Equalizer band curve (`targetGainDb - headroomOffset`), providing mathematically identical clipping prevention without crashing the HAL.

### Root Cause 5: Virtualizer Ineffectiveness on Bluetooth Earbuds
* **Finding**: Android's default `Virtualizer` operates in transaural mode (designed for stereo speakers) unless explicitly forced into binaural mode.
* **Failure**: On Bluetooth A2DP earbuds, Android ignored the virtualizer strength setting because the HAL did not automatically detect the transducer type as binaural headphones.
* **Remediation**: Implemented `virtualizer.forceVirtualizationMode(Virtualizer.VIRTUALIZATION_MODE_BINAURAL)`. When earbuds or headphones are active, the DSP engages full HRTF binaural processing.

### Root Cause 6: Disconnect Between UI State and Native HAL Status
* **Finding**: `AudioLabModal.tsx` displayed active effect state solely based on React component state, offering no telemetry from the underlying Media3 audio session or Android HAL.
* **Remediation**: Added bidirectional native verification via `confirmAudioEffectsApplied()` and live telemetry in `AudioLabModal.tsx` indicating the active ExoPlayer AudioSession ID, binaural status, and dynamic headroom protection.

---

## 3. Audit Verification Summary

| Component | Pre-Audit Status | Post-Remediation Status |
| :--- | :--- | :--- |
| **Original Preset** | Left previous DSP active | Clean uncolored bitstream bypass |
| **AURA Signature** | Generic treble curve | Audiophile V-contour (+3.5 dB sub-bass, -1.0 dB mid-mud, +3.5 dB air) |
| **Deep Bass** | Weak / ignored | +8 dB 32Hz, +7 dB 64Hz low-shelf + 850 mB hardware boost + 3.5 dB headroom |
| **Vocal Clarity** | Unregistered | Low-mid de-mudding (-3 dB 32Hz) + forward vocal presence (+5 dB 2kHz) |
| **Instrument Detail** | Unregistered | Mid definition (+3.5 dB 4kHz) + sparkle (+6.0 dB 16kHz air) |
| **Immersive** | Unregistered | Binaural virtualization (`VIRTUALIZATION_MODE_BINAURAL`) + center vocal lock |
| **LoudnessEnhancer** | Crashing on negative gain | Safe clamping `>= 0` with EQ band-level headroom attenuation |
| **Playback Continuity** | Risk of reset | Zero playback interruption, track restart, or queue disruption |
