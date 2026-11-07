# AURA Mobile — Media3 ExoPlayer & Android Audio Output Audit

## Executive Summary
This document audits the AndroidX Media3 ExoPlayer (v1.5.1) engine in AURA Mobile, examining decoder selection, `AudioTrack` configuration, PCM bit depth, audio focus handling, hardware offload compatibility, and interaction with Android's system audio stack.

---

## 1. Media3 ExoPlayer Configuration (`AuraPlaybackService.java`)

```java
// Media3 Service Audio Configuration
AudioAttributes audioAttributes = new AudioAttributes.Builder()
        .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
        .setUsage(C.USAGE_MEDIA)
        .build();

DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
        .setBufferDurationsMs(15000, 60000, 1500, 3000)
        .setPrioritizeTimeOverSizeThresholds(true)
        .build();

player = new ExoPlayer.Builder(this)
        .setMediaSourceFactory(new DefaultMediaSourceFactory(dataSourceFactory))
        .setAudioAttributes(audioAttributes, true) // Automatic Audio Focus management
        .setHandleAudioBecomingNoisy(true)        // Pauses on earbud disconnection
        .setLoadControl(loadControl)
        .setWakeMode(C.WAKE_MODE_NETWORK)          // Background playback lock
        .build();
```

---

## 2. Technical Evaluation of Audio Output Mechanics

### 2.1 Decoder Support (`MediaCodec` HAL)
- **AAC-LC**: Hardware decoded via `c2.qti.aac.decoder` on Qualcomm platforms (Snapdragon 685) or software fallback `c2.android.aac.decoder`. Provides sub-5ms decode latency and minimal CPU power consumption.
- **FLAC**: Decoded via native Media3 FLAC parser and `c2.android.flac.decoder`. Bit-perfect decompression into Linear PCM.
- **Dolby Atmos / E-AC-3 JOC**: Detected via `android.media.MediaCodecList`. When available, Media3 supports spatial bitstream passthrough; when unsupported, software downmix to stereo PCM occurs.

### 2.2 PCM Output & AudioTrack Sink
- Media3's `DefaultAudioSink` initializes an `AudioTrack` instance using the parameters negotiated with `AudioServer`:
  - Standard Output: `AudioFormat.ENCODING_PCM_16BIT`, Stereo, 44.1 kHz or 48.0 kHz.
  - High-Resolution Output: `AudioFormat.ENCODING_PCM_24BIT_PACKED` or `AudioFormat.ENCODING_PCM_32BIT` where supported by the HAL.
- **Audio Offload vs Hardware Equalizer**:
  - *Critical Architectural Consideration*: Android Audio Offload (`AudioTrack.setOffloadedPlayback()`) routes raw compressed audio directly to the audio DSP, bypassing the CPU and Android's audio mixer to save battery.
  - **However**, when Audio Offload is active, standard Android `AudioEffect` instances (such as our 10-band `Equalizer`, `BassBoost`, `Virtualizer`, and `LoudnessEnhancer`) **cannot attach to the stream** because the audio does not pass through AudioFlinger's software/HAL processing blocks!
  - Therefore, to preserve full Audio Lab / 10-band EQ functionality, Media3 must remain in high-precision non-offloaded PCM mode.

### 2.3 Resampling & Sample Rate Handling
- **Android AudioFlinger Mixer Rate**: Modern Android devices operate a native mixer clock at 48.0 kHz.
- When ExoPlayer outputs 44.1 kHz PCM (from standard AAC or 16-bit 44.1kHz FLAC):
  - AudioFlinger automatically resamples 44.1 kHz to 48.0 kHz using an asynchronous polyphase sinc filter.
  - This resampling is transparent and imperceptible, but must be truthfully disclosed in the technical diagnostics panel as `Resampled: 44.1 kHz -> 48.0 kHz (AudioFlinger Mixer)`.
- When ExoPlayer outputs 96.0 kHz PCM over an LDAC Bluetooth connection operating at 96 kHz:
  - AudioFlinger routes the 96 kHz PCM directly to the LDAC encoder without downsampling.

### 2.4 Gapless Playback & Lookahead
- Media3 ExoPlayer natively supports gapless playback using encoder delay and padding metadata contained in AAC (`iTunSMPB`) and FLAC (`METADATA_BLOCK_VORBIS_COMMENT`) headers.
- The dual-item playlist architecture implemented in AURA (`setNextMediaItem`) guarantees zero buffer gap between consecutive tracks.

### 2.5 Audio Focus & Routing Transients
- `audioAttributes, true`: Handles Android audio focus automatically:
  - Incoming phone calls: pauses playback.
  - Navigation / notifications: ducks volume smoothly.
  - `handleAudioBecomingNoisy(true)`: Immediately pauses playback when Bluetooth earbuds disconnect or power down, preventing audio leaks to the phone speaker.

