# AURA Audio Lab — Spatial Audio Architecture & Binaural Virtualization

## 1. Architectural Philosophy

Spatial Audio in AURA Mobile delivers genuine three-dimensional acoustic localization over standard stereo headphones and Bluetooth earbuds. Unlike artificial reverb processors that introduce muddy phase smearing, AURA's spatial architecture leverages:

1. **Android Framework Virtualizer DSP** operating in forced Binaural mode (`VIRTUALIZATION_MODE_BINAURAL`).
2. **Android 12L / 13+ (API 32/33+) Spatializer API integration** for system-level spatial availability, head-tracking detection, and multichannel immersive levels.
3. **Acoustic Center-Vocal Locking** to prevent center channel cancellation or vocal thinning during soundstage expansion.

---

## 2. Audio Pipeline & HAL Integration

```
[ExoPlayer AudioTrack (Stereo PCM)]
                 │
                 ▼
     [AuraAudioEffectsManager.java]
                 │
  ┌──────────────┴──────────────────────────────┐
  ▼                                             ▼
[10-Band EQ + Center Vocal Shaping]    [Virtualizer: forceVirtualizationMode]
(Gains at 1kHz-2kHz elevated)          (VIRTUALIZATION_MODE_BINAURAL)
  │                                             │
  └──────────────┬──────────────────────────────┘
                 ▼
      [Android Audio HAL Virtualizer]
                 │
                 ▼
[Bluetooth A2DP Audio Pipeline (Earbuds / Headphones)]
```

### 2.1 Native Binaural Virtualizer Configuration

In `AuraAudioEffectsManager.java`:

```java
private void configureVirtualizerMode() {
    if (virtualizer == null) return;
    try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN) {
            boolean binauralSupported = virtualizer.canVirtualize(
                    android.media.AudioFormat.CHANNEL_OUT_STEREO,
                    Virtualizer.VIRTUALIZATION_MODE_BINAURAL
            );
            if (binauralSupported) {
                virtualizer.forceVirtualizationMode(Virtualizer.VIRTUALIZATION_MODE_BINAURAL);
                isBinauralForced = true;
                Log.i(TAG, "Virtualizer forced to VIRTUALIZATION_MODE_BINAURAL");
            }
        }
    } catch (Exception e) {
        Log.w(TAG, "Could not force Virtualizer binaural mode: " + e.getMessage());
    }
}
```

* **Why this is critical**: On Android devices connected via Bluetooth A2DP, the default virtualizer mode defaults to transaural or off. Calling `forceVirtualizationMode(Virtualizer.VIRTUALIZATION_MODE_BINAURAL)` commands the HAL audio effect engine to apply Head-Related Transfer Function (HRTF) filtering tailored specifically for in-ear and over-ear listening.

---

## 3. Android 12L/13+ Spatializer Telemetry

AURA queries the platform `android.media.Spatializer` via `AudioManager.getSpatializer()` on API 32+:

```java
if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S_V2) {
    AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
    if (am != null) {
        Spatializer sp = am.getSpatializer();
        spatial.put("supported", true);
        spatial.put("available", sp.isAvailable());
        spatial.put("enabled", sp.isEnabled());
        spatial.put("immersiveLevel", sp.getImmersiveAudioLevel());
        spatial.put("headTrackingSupported", sp.isHeadTrackerAvailable());
    }
}
```

This telemetry is exposed directly to the React store (`useAudioLabStore.ts`) and rendered live in `AudioLabModal.tsx`.

---

## 4. Acoustic Safeguards: Center Vocal Image Stability

A common defect in consumer 3D audio implementations is **center channel thinning**: widening the stereo field often introduces comb-filtering or out-of-phase summing that makes the lead singer sound distant, hollow, or pushed into the background.

AURA prevents this defect through coordinated acoustic EQ shaping:

1. **Vocal Anchor Frequencies**: The 1 kHz and 2 kHz bands are given a dedicated positive lift (`+1.5 dB` at 1 kHz, `+2.0 dB` at 2 kHz) to anchor lead vocals and speech fundamentals firmly in the phantom center.
2. **Sub-Bass Foundation**: 32 Hz (`+2.5 dB`) and 64 Hz (`+2.0 dB`) are preserved to prevent low-end phase decoupling.
3. **Air & Reflection**: 8 kHz (`+3.5 dB`) and 16 kHz (`+4.0 dB`) simulate natural room acoustics and early reflections without sibilance.

---

## 5. Mono Downmix & Speaker Compatibility

* **Transducer Awareness**: If the audio route switches from Bluetooth earbuds to the phone's internal loudspeaker, `isBinauralForced` is automatically updated and transaural mode or bypass is maintained to avoid phase cancellation on mono or small stereo phone speakers.
* **Mono Compatibility**: If the track is mono (1 channel), virtualizer strength is safely bypassed, preserving original centered audio.
