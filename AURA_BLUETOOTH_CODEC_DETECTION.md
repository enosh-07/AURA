# AURA Mobile — Bluetooth Codec Detection & Audio Routing Intelligence

## Executive Summary
This document specifies the Bluetooth intelligence engine for AURA Mobile. It details how the application detects active audio output routes, monitors connection state changes in real time, and identifies negotiated Bluetooth codecs (SBC, AAC, aptX, aptX HD, LDAC, LC3) on modern Android devices (Android 14 / API 34).

---

## 1. Android Bluetooth & Audio Routing APIs

```mermaid
flowchart TD
    AndroidSystem[Android System Event / AudioManager] -->|AudioDeviceCallback / Bluetooth Intent| AuraPlugin[AuraExoPlayerPlugin]
    
    AuraPlugin --> DetectRoute{Examine Active Outputs via AudioManager.getDevices}
    
    DetectRoute -->|TYPE_BLUETOOTH_A2DP (8)| QueryA2DP[Query BluetoothA2dp Profile Proxy]
    DetectRoute -->|TYPE_BLE_HEADSET (26)| QueryLEAudio[Query BluetoothLeAudio Profile Proxy]
    DetectRoute -->|TYPE_WIRED_HEADSET (3) / TYPE_USB_HEADSET (22)| QueryWired[Wired / USB Direct Output]
    DetectRoute -->|TYPE_BUILTIN_SPEAKER (2)| QuerySpeaker[Internal Built-in Speaker]
    
    QueryA2DP --> ExtractCodec[Inspect BluetoothCodecStatus via getCodecStatus]
    ExtractCodec --> MapCodec{Map Codec Integer to Profile}
    MapCodec -->|0| CodecSBC[SBC - Low Complexity Subband]
    MapCodec -->|1| CodecAAC[AAC - Advanced Audio Coding]
    MapCodec -->|2| CodecAptX[Qualcomm aptX]
    MapCodec -->|3| CodecAptXHD[Qualcomm aptX HD]
    MapCodec -->|4| CodecLDAC[Sony LDAC Hi-Res]
    MapCodec -->|5| CodecLC3[LC3 - LE Audio]
    MapCodec -->|Unknown / Protected| CodecUnavailable[Unavailable / Protected]
    
    QueryLEAudio --> CodecLC3
    
    CodecSBC --> NotifyBridge[Emit audioRouteChanged to React Audio Store]
    CodecAAC --> NotifyBridge
    CodecAptX --> NotifyBridge
    CodecAptXHD --> NotifyBridge
    CodecLDAC --> NotifyBridge
    CodecLC3 --> NotifyBridge
    CodecUnavailable --> NotifyBridge
    QueryWired --> NotifyBridge
    QuerySpeaker --> NotifyBridge
```

---

## 2. Technical API Implementation Strategy

### 2.1 Route Detection via `AudioManager`
Using `AudioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)`:
```java
AudioDeviceInfo[] devices = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
for (AudioDeviceInfo dev : devices) {
    int type = dev.getType();
    if (type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || 
        type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
        type == AudioDeviceInfo.TYPE_BLE_SPEAKER) {
        // Bluetooth active output detected
        String name = dev.getProductName().toString();
        ...
    }
}
```

### 2.2 Bluetooth Codec Inspection via `BluetoothA2dp`
In Android 8.0+ (API 26+) and refined in Android 14 (API 34):
- The `BluetoothA2dp` proxy interface provides `BluetoothCodecStatus getCodecStatus(BluetoothDevice device)`.
- `BluetoothCodecConfig` delivers:
  1. `getCodecType()`:
     - `0`: SBC (`SOURCE_CODEC_TYPE_SBC`)
     - `1`: AAC (`SOURCE_CODEC_TYPE_AAC`)
     - `2`: aptX (`SOURCE_CODEC_TYPE_APTX`)
     - `3`: aptX HD (`SOURCE_CODEC_TYPE_APTX_HD`)
     - `4`: LDAC (`SOURCE_CODEC_TYPE_LDAC`)
     - `5` or `6`: LC3 (`SOURCE_CODEC_TYPE_LC3`)
  2. `getSampleRate()`:
     - Bitmask mapping: `44.1 kHz`, `48.0 kHz`, `88.2 kHz`, `96.0 kHz`, `176.4 kHz`, `192.0 kHz`.
  3. `getBitsPerSample()`:
     - Bitmask mapping: `16-bit`, `24-bit`, `32-bit`.
  4. `getChannelMode()`:
     - `Mono` (1 << 0) or `Stereo` (1 << 1).

### 2.3 Real-Time Route Change Listener (`AudioDeviceCallback`)
Registering an `AudioDeviceCallback` directly inside `AuraExoPlayerPlugin.java`:
```java
audioManager.registerAudioDeviceCallback(new AudioDeviceCallback() {
    @Override
    public void onAudioDevicesAdded(AudioDeviceInfo[] addedDevices) {
        refreshAudioRouteAndNotify();
    }

    @Override
    public void onAudioDevicesRemoved(AudioDeviceInfo[] removedDevices) {
        refreshAudioRouteAndNotify();
    }
}, mainHandler);
```
This guarantees that whenever the user puts their earbuds in their ears or takes them out, AURA updates its diagnostics in real time without audio glitches.

---

## 3. Fallback & Safe Degradation Boundaries
1. **Manufacturer Permission Boundaries**:
   Some Android OEM builds restrict `getCodecStatus()` behind `android.permission.BLUETOOTH_PRIVILEGED`.
   - When reflection or API call returns null or throws `SecurityException`, AURA **must not crash**.
   - It reports:
     `Route: Bluetooth A2DP • Device: <Earbud Name> • Codec: [UNAVAILABLE - OEM RESTRICTED]`.
2. **Never Force Codecs**:
   Android's Bluetooth stack and the earbud firmware negotiate the optimal codec during the AVDTP handshake. Attempting to force an unsupported codec causes immediate Bluetooth disconnects or silent audio failure. AURA observes and reports; it never overrides.

