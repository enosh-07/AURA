# AURA Audio Lab — Preset Processing Configurations & Acoustic Specifications

## Overview

This specification documents the acoustic architecture, 10 ISO band frequency response contours, BassBoost parameters, Virtualizer configurations, and digital headroom offsets for all 6 presets in AURA Mobile Audio Lab.

---

## 1. 10 ISO Standard Frequency Bands

All Equalizer calculations map smoothly onto Android's 10 ISO center frequencies:

| Band Index | ISO Center Frequency | Acoustic Band Region |
| :---: | :---: | :--- |
| **0** | 32 Hz | Sub-bass rumble and foundation |
| **1** | 64 Hz | Bass punch and kick weight |
| **2** | 125 Hz | Upper bass warmth and resonance |
| **3** | 250 Hz | Low-mid transition / mud control |
| **4** | 500 Hz | Lower midrange body and warmth |
| **5** | 1,000 Hz (1 kHz) | Vocal core and fundamental harmonics |
| **6** | 2,000 Hz (2 kHz) | Vocal presence and clarity |
| **7** | 4,000 Hz (4 kHz) | Percussion attack and presence |
| **8** | 8,000 Hz (8 kHz) | Treble brightness and cymbal bite |
| **9** | 16,000 Hz (16 kHz) | Upper treble air and micro-detail |

---

## 2. Exhaustive Preset Specifications

### 1. Original (Bit-Perfect Reference Bypass)
* **Design Objective**: Unprocessed studio master reference playback. Bypasses all equalization, bass boosting, stereo manipulation, and dynamics processing.
* **10-Band Gains (dB)**:
  `[0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]`
* **BassBoost**: `0.0` (Bypassed)
* **Virtualizer**: `0.0` (Bypassed)
* **Stereo Width**: `1.0` (Neutral stereo)
* **Dynamic Headroom Reduction**: `0.0 dB`
* **Hardware Preamp**: `0.0 dB`
* **Telemetry**: `systemEqBypassed: true`, `isOriginalBypassed: true`.

---

### 2. AURA Signature (Balanced Audiophile Contour)
* **Design Objective**: Harmonically rich audiophile profile inspired by the Harman In-Ear Target Curve. Controlled low-end warmth, scooped low-mids to eliminate boxiness, elevated upper-mid presence, and shimmering top-end air.
* **10-Band Gains (dB)**:
  `[+3.5, +3.0, +1.5, -1.0, -0.5, +1.0, +2.5, +2.0, +3.0, +3.5]`
* **BassBoost**: `0.25` (250 mB hardware low-frequency enhancement)
* **Virtualizer**: `0.15` (1.15x natural acoustic stage)
* **Stereo Width**: `1.15`
* **Dynamic Headroom Reduction**: `-1.8 dB` (Applied via band gain attenuation to prevent inter-sample clipping on Bluetooth A2DP codecs)
* **Hardware Preamp**: `0.0 dB`

---

### 3. Deep Bass (Parametric Low-Shelf Foundation)
* **Design Objective**: Extended sub-bass power and chest impact for electronic, hip-hop, dub, and cinema tracks without muddying vocals or acoustic instruments.
* **10-Band Gains (dB)**:
  `[+8.0, +7.0, +4.5, +1.5, -1.5, -1.5, 0.0, +0.5, +1.0, +1.5]`
* **BassBoost**: `0.85` (850 mB hardware low-shelf boost)
* **Virtualizer**: `0.10` (1.10x stereo width)
* **Stereo Width**: `1.10`
* **Dynamic Headroom Reduction**: `-3.5 dB` (Calibrated progressive headroom attenuation to guarantee 0% digital clipping on downstream DACs)
* **Hardware Preamp**: `0.0 dB`

---

### 4. Vocal Clarity (Intelligibility & Sibilance-Controlled Presence)
* **Design Objective**: Elevates dialogue, lead vocals, podcasts, and acoustic singer-songwriter tracks. Cleans low-end rumble and boxy resonance while boosting articulation between 1 kHz and 4 kHz without harsh sibilance.
* **10-Band Gains (dB)**:
  `[-3.0, -2.5, -2.5, -2.0, +1.0, +3.5, +5.0, +4.0, +1.5, -0.5]`
* **BassBoost**: `0.0` (Zeroed out to prevent vocal masking)
* **Virtualizer**: `0.05` (Tight, focused center imaging)
* **Stereo Width**: `1.05`
* **Dynamic Headroom Reduction**: `-1.5 dB`
* **Hardware Preamp**: `0.0 dB`

---

### 5. Instrument Detail (Midrange Articulation & Treble Sparkle)
* **Design Objective**: Designed for classical, acoustic, progressive rock, and jazz. Accentuates string plucked transients, brass bite, snare snap, and cymbal shimmer with accurate spatial separation.
* **10-Band Gains (dB)**:
  `[+1.5, +2.0, +1.0, 0.0, +1.0, +2.0, +3.0, +3.5, +4.5, +6.0]`
* **BassBoost**: `0.10` (100 mB subtle low-end body)
* **Virtualizer**: `0.25` (1.25x instrument separation stage)
* **Stereo Width**: `1.25`
* **Dynamic Headroom Reduction**: `-2.0 dB`
* **Hardware Preamp**: `0.0 dB`

---

### 6. Immersive / Spatial Audio (Binaural 3D Virtualization)
* **Design Objective**: Re-creates a three-dimensional acoustic soundstage for Bluetooth earbuds and headphones. Utilizes Android HAL binaural HRTF filtering with center vocal image stability.
* **10-Band Gains (dB)**:
  `[+2.5, +2.0, +1.0, +0.5, +1.0, +1.5, +2.0, +2.5, +3.5, +4.0]`
* **BassBoost**: `0.20` (200 mB room acoustic foundation)
* **Virtualizer**: `0.75` (Strong binaural virtualization)
* **Virtualization Mode**: `VIRTUALIZATION_MODE_BINAURAL` (Forced)
* **Stereo Width**: `1.45`
* **Dynamic Headroom Reduction**: `-1.5 dB`
* **Hardware Preamp**: `0.0 dB`

---

## 3. Intensity Modulation Curves

Each preset supports three user-selectable intensity tiers:

| Intensity Tier | Multiplier | Acoustic Characteristic | Headroom Action |
| :--- | :---: | :--- | :--- |
| **Low** | `0.5x` (50%) | Gentle, subtle coloration | `0.0 dB` additional headroom required |
| **Balanced** | `1.0x` (100%) | Calibrated acoustic target | Standard headroom reduction active |
| **High** | `1.4x` (140%) | Aggressive, energetic contour | Dynamic progressive headroom attenuation up to `-5.0 dB` |

### Mathematics of Intensity Scaling
For any base band gain $G_i$ and multiplier $M$:
$$G_{\text{scaled}, i} = \max\left(-12.0, \min\left(12.0, \text{round}(G_i \cdot M \cdot 10) / 10\right)\right)$$

For bypassed presets (`Original`), band gains remain strictly `0.0 dB` across all intensity tiers.

---

## 4. Digital Headroom Compensation Mathematics

When positive frequency gains are boosted, the peak signal can exceed $0\text{ dBFS}$ (Full Scale), causing severe clipping upon conversion to fixed-point PCM or when encoded into Bluetooth codecs (AAC, SBC, aptX, LDAC).

To eliminate clipping without crashing Android's `LoudnessEnhancer`, AURA applies **Digital Headroom Offsetting**:

1. Calculate maximum positive gain across all 10 bands and BassBoost:
   $$G_{\text{max}} = \max\left(\max_{i}(G_i), \text{bassBoostStrength} \cdot 6.5\right)$$
2. Compute progressive headroom offset $H$:
   $$H = \begin{cases}
   \min\left(6.0, G_{\text{max}} \cdot 0.45\right) & \text{if } G_{\text{max}} > 4.0\text{ dB} \\
   G_{\text{max}} \cdot 0.35 & \text{if } 1.5\text{ dB} < G_{\text{max}} \le 4.0\text{ dB} \\
   0.0 & \text{if } G_{\text{max}} \le 1.5\text{ dB}
   \end{cases}$$
3. Apply offset to each physical hardware band:
   $$G_{\text{hardware}, i} = G_{\text{scaled}, i} - H$$

This shifts the entire frequency response downward by $H\text{ dB}$, preserving the relative frequency slope identically while keeping all samples safely below $0\text{ dBFS}$.
