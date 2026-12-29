package com.aura.app

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.Spatializer
import android.os.Build
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject

/**
 * Kotlin helper wrapping Android 12L/13+ (API 32+) Spatializer capabilities
 * and audio-routing spatialization inspection cleanly across minSdk 24+.
 */
class SpatialAudioHelper(context: Context) {

    private val appContext: Context = context.applicationContext
    private val audioManager: AudioManager? =
        appContext.getSystemService(AudioManager::class.java)
    private val spatializer: Spatializer? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S_V2) {
            try {
                audioManager?.spatializer
            } catch (_: Throwable) {
                null
            }
        } else {
            null
        }

    // --- 1. Immersive Audio Level ---
    fun getImmersiveLevel(): Int? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S_V2) return null
        return try {
            spatializer?.immersiveAudioLevel
        } catch (_: Throwable) {
            null
        }
    }

    // --- 2. Supported Channel Masks (Stereo, 5.1 AAC, 5.1 PCM) ---
    fun getSupportedChannelMasks(): IntArray? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return null
        return try {
            spatializer?.spatializedChannelMasks?.toIntArray()
        } catch (_: Throwable) {
            null
        }
    }

    // --- 3. Spatialization Mode (2 = Binaural Headphones/BT, 3 = Transaural Speaker, 0 = Off) ---
    fun getSpatializationMode(): Int? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S_V2 || spatializer == null) return null
        return try {
            if (!isSpatializerAvailable() && !isSpatializerEnabled()) {
                0
            } else {
                val outputs = audioManager?.getDevices(AudioManager.GET_DEVICES_OUTPUTS) ?: emptyArray()
                val hasHeadphoneOrBt = outputs.any { dev ->
                    dev.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
                        dev.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
                        dev.type == AudioDeviceInfo.TYPE_BLE_SPEAKER ||
                        dev.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                        dev.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                        dev.type == AudioDeviceInfo.TYPE_USB_HEADSET
                }
                if (hasHeadphoneOrBt) 2 else 3
            }
        } catch (_: Throwable) {
            0
        }
    }

    // --- 4. Spatialization Strength / Immersive Capability Level ---
    fun getSpatializationLevel(): Int? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S_V2 || spatializer == null) return null
        return try {
            if (!isSpatializerEnabled()) 0 else getImmersiveLevel()
        } catch (_: Throwable) {
            null
        }
    }

    // --- 5. Head Tracking Availability ---
    fun isHeadTrackingAvailable(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return false
        return try {
            spatializer?.isHeadTrackerAvailable ?: false
        } catch (_: Throwable) {
            false
        }
    }

    // --- 6. Spatializer Enabled by User/System ---
    fun isSpatializerEnabled(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S_V2) return false
        return try {
            spatializer?.isEnabled ?: false
        } catch (_: Throwable) {
            false
        }
    }

    // --- 7. Spatializer Available for Current Routing ---
    fun isSpatializerAvailable(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S_V2) return false
        return try {
            spatializer?.isAvailable ?: false
        } catch (_: Throwable) {
            false
        }
    }

    // --- 8. Can Music Be Spatialized? ---
    fun canMusicBeSpatialized(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S_V2 || spatializer == null) return false
        return try {
            val attributes = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build()

            val format = AudioFormat.Builder()
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setSampleRate(44100)
                .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
                .build()

            spatializer.canBeSpatialized(attributes, format)
        } catch (_: Throwable) {
            false
        }
    }

    /**
     * Packages all Spatializer telemetry cleanly into a Capacitor JSObject.
     */
    @JvmOverloads
    fun toJSObject(binauralVirtualizationActive: Boolean = false): JSObject {
        val status = JSObject()
        val isSupported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S_V2 && spatializer != null
        status.put("supported", isSupported)
        status.put("available", isSpatializerAvailable())
        status.put("enabled", isSpatializerEnabled())
        status.put("immersiveLevel", getImmersiveLevel() ?: 0)
        status.put("spatializationMode", getSpatializationMode() ?: 0)
        status.put("spatializationLevel", getSpatializationLevel() ?: 0)
        status.put("headTrackingSupported", isHeadTrackingAvailable())
        status.put("canSpatializeMusic", canMusicBeSpatialized())
        status.put("binauralVirtualizationActive", binauralVirtualizationActive)

        val masksArray = JSArray()
        getSupportedChannelMasks()?.forEach { mask ->
            masksArray.put(mask)
        }
        status.put("supportedChannelMasks", masksArray)
        return status
    }
}
