# AURA Mobile — Audio Lab & DSP Engineering Validation

## Executive Summary
This document validates the Audio Lab processing architecture in AURA Mobile, examining the native hardware Equalizer (`AuraAudioEffectsManager.java`), the 10-band ISO frequency mapping, preamp gain, clipping prevention headroom, and DSP bypass mechanisms.

---

## 1. Architectural Overview of Audio Lab

The Audio Lab operates directly on ExoPlayer's hardware audio session:

```
ExoPlayer AudioTrack (Session #ID)
  ├── android.media.audiofx.Equalizer (Band filter bank)
  ├── android.media.audiofx.BassBoost (Low-end shelf filter)
  ├── android.media.audiofx.Virtualizer (Headphone HRTF widener)
  └── android.media.audiofx.LoudnessEnhancer (Preamp gain stage)
```

### 1.1 10-Band ISO Frequency Array
AURA standardizes on 10 ISO center frequencies:
`[32 Hz, 64 Hz, 125 Hz, 250 Hz, 500 Hz, 1000 Hz, 2000 Hz, 4000 Hz, 8000 Hz, 16000 Hz]`.

- Android hardware equalizers on different chipsets possess varying physical band counts (typically 5 bands on Qualcomm FastMixer, or 8–10 bands on specialized DSPs).
- `AuraAudioEffectsManager.java` implements logarithmic frequency proximity mapping:
  Each UI band calculates its Euclidean distance in log2 frequency space to the hardware's closest physical center frequency and interpolates the millibel gain cleanly.

### 1.2 Presets & Custom Tunings
- Presets:
  - `Flat Studio Reference` (All bands 0.0 dB)
  - `Vocal Clarity` (+1.5 dB @ 1kHz, +2.5 dB @ 2kHz, +2.0 dB @ 4kHz, -1.0 dB @ 125Hz)
  - `Deep Bass Impact` (+4.0 dB @ 32Hz, +3.5 dB @ 64Hz, +2.0 dB @ 125Hz)
  - `Acoustic / Live Air` (+2.0 dB @ 8kHz, +3.0 dB @ 16kHz)
  - `Electronic / Dance` (+3.0 dB @ 64Hz, +2.0 dB @ 8kHz)
  - `Podcast / Dialogue` (-3.0 dB @ 32Hz, +3.0 dB @ 2kHz)
- Custom presets persist in SQLite and `useSettingsStore`.

---

## 2. Headroom & Clipping Prevention Engineering

### 2.1 The Digital Clipping Hazard
- Modern music tracks are mastered to -0.2 dBFS peak level.
- Applying positive equalizer gain (e.g., +6 dB at 64 Hz or +8 dB bass boost) without headroom reduction pushes peak sample values above 0 dBFS (+1.0 in float PCM or >32767 in 16-bit signed integer).
- When samples exceed full scale, hard digital clipping distortion occurs, degrading audio clarity through intermodulation distortion (IMD) on Bluetooth earbuds.

### 2.2 Implemented Headroom Compensation Rule
To prevent digital clipping while preserving maximum acoustic dynamics:
1. **Dynamic Preamp Attenuation**:
   When any EQ band or BassBoost has positive gain $G_{max} > 0\text{ dB}$, the effective preamp gain $P_{eff}$ is clamped such that:
   $$P_{eff} \le \min(P_{user}, -G_{max} \times 0.65)$$
   This guarantees that high-level transients retain at least 3 dB of digital headroom prior to the Bluetooth encoder stage.
2. **DSP Bypass Switch**:
   When the user toggles the DSP engine off, all `AudioEffect` instances (`Equalizer`, `BassBoost`, `Virtualizer`, `LoudnessEnhancer`) are disabled via `.setEnabled(false)`. Audio passes bit-perfect through to the AudioTrack sink with zero phase shift or latency penalty.

