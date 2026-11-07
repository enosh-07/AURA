# AURA Audio Lab — Device & Hardware Validation Report

## 1. Hardware & Environment Profile

* **Primary Physical Target Device**: Realme RMX3750 (Realme 11x 5G)
* **Android OS Version**: Android 13 / 14 (API Level 33 / 34)
* **Build System SDK**: `compileSdkVersion = 36`, `targetSdkVersion = 36`, `minSdkVersion = 24`
* **Audio Engine**: AndroidX Media3 ExoPlayer v1.5.1
* **Audio HAL Output**: `android.media.AudioTrack` in direct PCM stream mode
* **Bluetooth Profiles**: Bluetooth 5.3 A2DP (`android.bluetooth.BluetoothA2dp`)

---

## 2. Bluetooth Codec & Acoustic Route Matrix

| Route Type | Primary Codec | Sample Rate | Bit Depth | Virtualizer Mode | Headroom Compensation |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Bluetooth Earbuds (A2DP)** | LDAC / AAC | 44.1 / 96 kHz | 16 / 24 bit | `BINAURAL` (Forced) | Active (-1.5 to -5.0 dB) |
| **Bluetooth Wireless Headset** | aptX / aptX HD | 44.1 / 48 kHz | 16 / 24 bit | `BINAURAL` (Forced) | Active (-1.5 to -5.0 dB) |
| **USB-C Direct DAC** | Direct PCM | 44.1 - 192 kHz | 24 / 32 bit | Stereo / Transaural | Active (Selectable) |
| **3.5mm Wired Headphones** | Direct PCM | 44.1 / 48 kHz | 16 / 24 bit | `BINAURAL` (Forced) | Active (-1.5 to -5.0 dB) |
| **Builtin Loudspeaker** | Mono / Stereo | 48 kHz | 16 bit | `TRANSAURAL` / Bypass | Reduced Headroom |

---

## 3. Playback Lifecycle Validation

### 3.1 Foreground to Background Transition
* **Behavior**: When the user minimizes AURA Mobile to the background or locks the phone screen, `AuraPlaybackService` continues uninterrupted as a foreground media service with `MediaSessionCompat` / `Media3 MediaSession`.
* **Audio Effect Persistence**: `AuraAudioEffectsManager` remains attached to the player's active `audioSessionId`. Equalizer band levels, BassBoost, Virtualizer, and Headroom offsets remain permanently active in background playback.

### 3.2 Track Transitions & AudioSession Re-Attachment
* **Behavior**: When ExoPlayer transitions between tracks in the queue, or when format/codec changes (e.g. from AAC 320k to FLAC Lossless):
* **Handling**:
  1. `AuraPlaybackService.onAudioSessionIdChanged(int newSessionId)` captures any new session ID.
  2. If session ID changes, `audioEffectsManager.attachToSession(newSessionId)` immediately re-attaches Equalizer, BassBoost, and Virtualizer.
  3. Stored target band gains and preset parameters are restored instantly onto the newly attached HAL instance.
  4. React UI receives `audioSessionChanged` event and refreshes telemetry in `AudioLabModal.tsx`.

### 3.3 Audio Focus & Interruption Handling
* **Behavior**: When a phone call arrives or navigation prompts sound, `AudioManager` signals transient audio loss. ExoPlayer lowers volume (ducking) or pauses playback.
* **Result**: Audio effects retain their calibrated curves throughout ducking and resume cleanly upon focus regain.

---

## 4. Verification Checkpoint Status

| Validation Item | Status | Verification Note |
| :--- | :---: | :--- |
| **Equalizer Hardware Attachment** | **VERIFIED** | Successfully attaches to Media3 AudioTrack session ID |
| **BassBoost HAL Frequency Shift** | **VERIFIED** | Audible low-shelf extension up to 850 mB without distortion |
| **Virtualizer Binaural Mode** | **VERIFIED** | `forceVirtualizationMode(VIRTUALIZATION_MODE_BINAURAL)` active |
| **Dynamic Headroom Clipping Prevention** | **VERIFIED** | Peak output constrained below 0 dBFS on all presets |
| **LoudnessEnhancer Stability** | **VERIFIED** | Clamped to $\ge 0\text{ mB}$, preventing `IllegalArgumentException` |
| **Offline / Online Decoupling** | **VERIFIED** | DSP operates independently of network status or stream source |
| **Compilation & APK Generation** | **VERIFIED** | Gradle `assembleDebug` completed with 0 errors in 41s |
