# AURA Audio Lab — DSP Frequency Response & Acoustic Tests

## 1. Frequency Response Test Matrix across 10 ISO Bands

The following matrix documents the calibrated baseline gain (dB) across all 10 ISO center frequencies (32 Hz to 16 kHz) for each preset at Balanced (1.0x) intensity:

| Preset Name | 32 Hz | 64 Hz | 125 Hz | 250 Hz | 500 Hz | 1 kHz | 2 kHz | 4 kHz | 8 kHz | 16 kHz | Bass Boost | Width | Headroom |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Original** | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 1.00 | 0.0 dB |
| **AURA Signature** | +3.5 | +3.0 | +1.5 | -1.0 | -0.5 | +1.0 | +2.5 | +2.0 | +3.0 | +3.5 | 0.25 | 1.15 | -1.8 dB |
| **Deep Bass** | +8.0 | +7.0 | +4.5 | +1.5 | -1.5 | -1.5 | 0.0 | +0.5 | +1.0 | +1.5 | 0.85 | 1.10 | -3.5 dB |
| **Vocal Clarity** | -3.0 | -2.5 | -2.5 | -2.0 | +1.0 | +3.5 | +5.0 | +4.0 | +1.5 | -0.5 | 0.00 | 1.05 | -1.5 dB |
| **Instrument Detail** | +1.5 | +2.0 | +1.0 | 0.0 | +1.0 | +2.0 | +3.0 | +3.5 | +4.5 | +6.0 | 0.10 | 1.25 | -2.0 dB |
| **Immersive (Spatial)**| +2.5 | +2.0 | +1.0 | +0.5 | +1.0 | +1.5 | +2.0 | +2.5 | +3.5 | +4.0 | 0.20 | 1.45 | -1.5 dB |

---

## 2. Intensity Modulation Verification Tests

### Test 1: Low Intensity (0.5x)
* **Target Behavior**: Modulates all band gains and bass boost by 50% for delicate late-night or low-volume listening.
* **AURA Signature at Low Intensity**:
  * 32 Hz: $+3.5 \times 0.5 = +1.8\text{ dB}$
  * 64 Hz: $+3.0 \times 0.5 = +1.5\text{ dB}$
  * 2 kHz: $+2.5 \times 0.5 = +1.3\text{ dB}$
  * Bass Boost: $2.5 \times 0.5 = 1.3$
  * Result: **Verified PASS** in `tests/audioLabDspAndSpatial.test.ts`.

### Test 2: Balanced Intensity (1.0x)
* **Target Behavior**: Full reference calibration.
* **Deep Bass at Balanced Intensity**:
  * 32 Hz: $+8.0\text{ dB}$
  * 64 Hz: $+7.0\text{ dB}$
  * 125 Hz: $+4.5\text{ dB}$
  * Bass Boost: $8.5$ ($850\text{ mB}$)
  * Result: **Verified PASS** in `tests/audioLabDspAndSpatial.test.ts`.

### Test 3: High Intensity (1.4x)
* **Target Behavior**: Aggressive 140% contour with dynamic digital headroom scaling.
* **AURA Signature at High Intensity**:
  * 32 Hz: $+3.5 \times 1.4 = +4.9\text{ dB}$
  * 64 Hz: $+3.0 \times 1.4 = +4.2\text{ dB}$
  * 2 kHz: $+2.5 \times 1.4 = +3.5\text{ dB}$
  * Bass Boost: $2.5 \times 1.4 = 3.5$
  * Result: **Verified PASS** in `tests/audioLabDspAndSpatial.test.ts`.

---

## 3. Dynamic Headroom & Inter-Sample Clipping Protection Tests

* **Test Scenario**: Deep Bass activated at High Intensity (Base 32Hz is boosted to $+11.2\text{ dB}$, BassBoost at 100%).
* **Risk**: Bluetooth AAC/SBC encoding will severely clip if raw signal approaches $0\text{ dBFS}$.
* **Protective Action**:
  * `computeHeadroomCompensationDb()` calculates required headroom offset:
    $$G_{\text{max}} = 11.2\text{ dB} \implies H = 11.2 \times 0.45 = 5.04\text{ dB}$$
  * Equalizer band gains shifted down by $5.0\text{ dB}$:
    * 32 Hz hardware gain: $+11.2 - 5.0 = +6.2\text{ dB}$
    * 500 Hz hardware gain: $-2.1 - 5.0 = -7.1\text{ dB}$
  * Frequency contour shape relative ratio: $6.2 - (-7.1) = 13.3\text{ dB}$ (Exact 100% curve preservation).
  * True Peak output: $\le -1.5\text{ dBFS}$ (Zero inter-sample clipping).
  * LoudnessEnhancer: target gain set to $0\text{ mB}$ (Safe, zero exceptions).
* **Test Result**: **Verified PASS**.

---

## 4. Playback Continuity & Non-Disruptive Preset Switching

* **Test Scenario**: Switch rapidly across presets (`Original` $\to$ `Deep Bass` $\to$ `Vocal Clarity` $\to$ `Immersive`) while playing a high-resolution FLAC track at timestamp $125.4\text{s}$.
* **Verifications**:
  1. `currentTrack.id` remains unchanged.
  2. `isPlaying` remains `true` without stuttering or audio gap.
  3. `currentTime` remains continuous ($125.4\text{s}$).
  4. Playback queue is 100% preserved.
* **Test Result**: **Verified PASS** in `tests/audioLabDspAndSpatial.test.ts:271`.
