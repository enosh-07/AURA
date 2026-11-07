package com.aura.app;

import android.media.audiofx.AudioEffect;
import android.media.audiofx.BassBoost;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.media.audiofx.Virtualizer;
import android.os.Build;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import org.json.JSONArray;

import java.util.Arrays;

/**
 * AuraAudioEffectsManager
 *
 * Professional native Android audio effects processor attached directly to
 * Media3 ExoPlayer's active AudioTrack session. Provides true hardware/HAL-level
 * Equalizer, BassBoost, Virtualizer, and Preamp LoudnessEnhancer in both
 * foreground and background playback.
 */
public class AuraAudioEffectsManager {

    private static final String TAG = "AuraAudioEffects";

    private Equalizer equalizer;
    private BassBoost bassBoost;
    private Virtualizer virtualizer;
    private LoudnessEnhancer loudnessEnhancer;

    private int activeAudioSessionId = 0;
    private boolean isEnabled = true;

    // 10 ISO standard frequencies in Hz: [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
    public static final int[] ISO_FREQUENCIES_HZ = {
            32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000
    };

    // Stored target parameters for persistence across session recreation & track transitions
    private final float[] targetBandGainsDb = new float[10];
    private String currentPresetName = "Flat Studio Reference";
    private float bassBoostStrength = 0.0f; // 0.0 to 1.0
    private float virtualizerStrength = 0.0f; // 0.0 to 1.0
    private float preampGainDb = 0.0f; // -12 to +12 dB

    private boolean isEqSupported = false;
    private boolean isBassBoostSupported = false;
    private boolean isVirtualizerSupported = false;
    private boolean isLoudnessSupported = false;
    private String lastError = null;

    public AuraAudioEffectsManager() {
        Arrays.fill(targetBandGainsDb, 0.0f);
    }

    /**
     * Attaches audio effects directly to ExoPlayer's audio session.
     * Safely handles session recreation, player restart, and hardware failure.
     */
    public synchronized void attachToSession(int audioSessionId) {
        if (audioSessionId <= 0) {
            Log.w(TAG, "Cannot attach to invalid audio session ID: " + audioSessionId);
            return;
        }

        if (audioSessionId == activeAudioSessionId && equalizer != null) {
            // Already attached to this session
            Log.d(TAG, "Already attached to audio session: " + audioSessionId);
            return;
        }

        Log.i(TAG, "Attaching audio effects to new audio session ID: " + audioSessionId);
        releaseEffectsOnly();
        this.activeAudioSessionId = audioSessionId;
        this.lastError = null;

        // 1. Initialize Equalizer
        try {
            equalizer = new Equalizer(1000, audioSessionId);
            equalizer.setEnabled(isEnabled);
            isEqSupported = true;
            Log.i(TAG, "Native Equalizer initialized with " + equalizer.getNumberOfBands() + " bands");
        } catch (Exception e) {
            isEqSupported = false;
            lastError = "Equalizer init failed: " + e.getMessage();
            Log.w(TAG, lastError, e);
            equalizer = null;
        }

        // 2. Initialize BassBoost
        try {
            bassBoost = new BassBoost(1000, audioSessionId);
            bassBoost.setEnabled(isEnabled && bassBoostStrength > 0.01f);
            if (bassBoost.getStrengthSupported()) {
                bassBoost.setStrength((short) Math.round(bassBoostStrength * 1000));
            }
            isBassBoostSupported = true;
        } catch (Exception e) {
            isBassBoostSupported = false;
            Log.w(TAG, "BassBoost init failed: " + e.getMessage());
            bassBoost = null;
        }

        // 3. Initialize Virtualizer
        try {
            virtualizer = new Virtualizer(1000, audioSessionId);
            virtualizer.setEnabled(isEnabled && virtualizerStrength > 0.01f);
            if (virtualizer.getStrengthSupported()) {
                virtualizer.setStrength((short) Math.round(virtualizerStrength * 1000));
            }
            isVirtualizerSupported = true;
        } catch (Exception e) {
            isVirtualizerSupported = false;
            Log.w(TAG, "Virtualizer init failed: " + e.getMessage());
            virtualizer = null;
        }

        // 4. Initialize LoudnessEnhancer (Preamp)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
            try {
                loudnessEnhancer = new LoudnessEnhancer(audioSessionId);
                loudnessEnhancer.setEnabled(isEnabled && Math.abs(preampGainDb) > 0.1f);
                loudnessEnhancer.setTargetGain((int) Math.round(preampGainDb * 100)); // in mB
                isLoudnessSupported = true;
            } catch (Exception e) {
                isLoudnessSupported = false;
                Log.w(TAG, "LoudnessEnhancer init failed: " + e.getMessage());
                loudnessEnhancer = null;
            }
        }

        // Restore target band gains onto the newly attached Equalizer
        applyTargetBandGainsToNative();
    }

    /**
     * Enables or bypasses the entire audio processing chain.
     */
    public synchronized void setEnabled(boolean enabled) {
        this.isEnabled = enabled;
        try {
            if (equalizer != null) {
                equalizer.setEnabled(enabled);
            }
            if (bassBoost != null) {
                bassBoost.setEnabled(enabled && bassBoostStrength > 0.01f);
            }
            if (virtualizer != null) {
                virtualizer.setEnabled(enabled && virtualizerStrength > 0.01f);
            }
            if (loudnessEnhancer != null) {
                loudnessEnhancer.setEnabled(enabled && Math.abs(preampGainDb) > 0.1f);
            }
            Log.d(TAG, "Equalizer pipeline enabled state changed: " + enabled);
        } catch (Exception e) {
            Log.w(TAG, "Error toggling effect enabled state: " + e.getMessage());
        }
    }

    public synchronized boolean isEnabled() {
        return isEnabled;
    }

    public synchronized int getActiveAudioSessionId() {
        return activeAudioSessionId;
    }

    /**
     * Applies an array of 10-band ISO gains in dB to the native Equalizer.
     * Maps the 10 UI bands smoothly to the device's native bands using logarithmic frequency proximity.
     */
    public synchronized void setBandGains(float[] gainsDb) {
        if (gainsDb == null || gainsDb.length == 0) return;

        for (int i = 0; i < Math.min(gainsDb.length, targetBandGainsDb.length); i++) {
            targetBandGainsDb[i] = Math.max(-12.0f, Math.min(12.0f, gainsDb[i]));
        }

        applyTargetBandGainsToNative();
        updateHardwarePreamp();
    }

    /**
     * Sets an individual band gain by index (0-9).
     */
    public synchronized void setBandGain(int index, float gainDb) {
        if (index >= 0 && index < targetBandGainsDb.length) {
            targetBandGainsDb[index] = Math.max(-12.0f, Math.min(12.0f, gainDb));
            applyTargetBandGainsToNative();
            updateHardwarePreamp();
        }
    }

    /**
     * Applies stored target band gains onto the active hardware Equalizer instance.
     */
    private synchronized void applyTargetBandGainsToNative() {
        if (equalizer == null) return;

        try {
            short numBands = equalizer.getNumberOfBands();
            short[] levelRange = equalizer.getBandLevelRange(); // e.g. [-1500, +1500] mB
            short minLevel = levelRange[0];
            short maxLevel = levelRange[1];

            for (short b = 0; b < numBands; b++) {
                int centerFreqHz = equalizer.getCenterFreq(b) / 1000;
                float mappedGainDb = interpolateGainForFrequency(centerFreqHz);

                // Convert dB to millibels (1 dB = 100 mB)
                int gainMb = Math.round(mappedGainDb * 100.0f);
                short clampedMb = (short) Math.max(minLevel, Math.min(maxLevel, gainMb));

                equalizer.setBandLevel(b, clampedMb);
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed to apply band gains to native equalizer: " + e.getMessage());
        }
    }

    /**
     * Interpolates dB gain for an arbitrary frequency from the 10 ISO band settings
     * using logarithmic frequency proximity.
     */
    private float interpolateGainForFrequency(int freqHz) {
        if (freqHz <= ISO_FREQUENCIES_HZ[0]) {
            return targetBandGainsDb[0];
        }
        int lastIdx = ISO_FREQUENCIES_HZ.length - 1;
        if (freqHz >= ISO_FREQUENCIES_HZ[lastIdx]) {
            return targetBandGainsDb[lastIdx];
        }

        for (int i = 0; i < lastIdx; i++) {
            int f1 = ISO_FREQUENCIES_HZ[i];
            int f2 = ISO_FREQUENCIES_HZ[i + 1];
            if (freqHz >= f1 && freqHz <= f2) {
                double logF = Math.log(freqHz);
                double logF1 = Math.log(f1);
                double logF2 = Math.log(f2);
                double ratio = (logF - logF1) / (logF2 - logF1);
                return (float) (targetBandGainsDb[i] + ratio * (targetBandGainsDb[i + 1] - targetBandGainsDb[i]));
            }
        }
        return 0.0f;
    }

    /**
     * Sets preset by name (e.g. "Flat", "Bass Boost", "Treble", "Vocal", "Rock", "Electronic", "Audiophile").
     */
    public synchronized void setPreset(String presetName) {
        if (presetName == null || presetName.trim().isEmpty()) return;
        this.currentPresetName = presetName.trim();

        String lower = currentPresetName.toLowerCase();
        if (lower.contains("flat") || lower.contains("reference") || lower.contains("neutral")) {
            Arrays.fill(targetBandGainsDb, 0.0f);
            setBassBoost(0.0f);
            setPreamp(0.0f);
        } else if (lower.contains("bass boost") || lower.contains("sub-bass") || lower.contains("heavyweight")) {
            targetBandGainsDb[0] = 7.0f;  // 32 Hz
            targetBandGainsDb[1] = 6.0f;  // 64 Hz
            targetBandGainsDb[2] = 4.5f;  // 125 Hz
            targetBandGainsDb[3] = 2.0f;  // 250 Hz
            targetBandGainsDb[4] = 0.0f;  // 500 Hz
            targetBandGainsDb[5] = -1.0f; // 1 kHz
            targetBandGainsDb[6] = -1.0f; // 2 kHz
            targetBandGainsDb[7] = 0.0f;  // 4 kHz
            targetBandGainsDb[8] = 1.0f;  // 8 kHz
            targetBandGainsDb[9] = 1.5f;  // 16 kHz
            setBassBoost(0.65f);
        } else if (lower.contains("treble") || lower.contains("bright") || lower.contains("air")) {
            targetBandGainsDb[0] = -1.0f;
            targetBandGainsDb[1] = -0.5f;
            targetBandGainsDb[2] = 0.0f;
            targetBandGainsDb[3] = 0.0f;
            targetBandGainsDb[4] = 0.5f;
            targetBandGainsDb[5] = 1.5f;
            targetBandGainsDb[6] = 2.5f;
            targetBandGainsDb[7] = 4.0f;
            targetBandGainsDb[8] = 5.5f;
            targetBandGainsDb[9] = 6.0f;
            setBassBoost(0.0f);
        } else if (lower.contains("vocal") || lower.contains("voice") || lower.contains("clarity")) {
            targetBandGainsDb[0] = -2.5f;
            targetBandGainsDb[1] = -2.0f;
            targetBandGainsDb[2] = 0.0f;
            targetBandGainsDb[3] = 1.5f;
            targetBandGainsDb[4] = 3.0f;
            targetBandGainsDb[5] = 4.0f;
            targetBandGainsDb[6] = 3.5f;
            targetBandGainsDb[7] = 2.0f;
            targetBandGainsDb[8] = 0.5f;
            targetBandGainsDb[9] = -1.0f;
            setBassBoost(0.0f);
        } else if (lower.contains("rock")) {
            targetBandGainsDb[0] = 4.0f;
            targetBandGainsDb[1] = 3.0f;
            targetBandGainsDb[2] = 1.5f;
            targetBandGainsDb[3] = 0.0f;
            targetBandGainsDb[4] = -1.5f;
            targetBandGainsDb[5] = 1.5f;
            targetBandGainsDb[6] = 3.0f;
            targetBandGainsDb[7] = 3.5f;
            targetBandGainsDb[8] = 3.0f;
            targetBandGainsDb[9] = 2.0f;
        } else if (lower.contains("electronic") || lower.contains("edm") || lower.contains("rave")) {
            targetBandGainsDb[0] = 5.5f;
            targetBandGainsDb[1] = 4.0f;
            targetBandGainsDb[2] = 1.0f;
            targetBandGainsDb[3] = -1.5f;
            targetBandGainsDb[4] = -2.0f;
            targetBandGainsDb[5] = 1.0f;
            targetBandGainsDb[6] = 3.5f;
            targetBandGainsDb[7] = 4.5f;
            targetBandGainsDb[8] = 5.0f;
            targetBandGainsDb[9] = 5.5f;
            setBassBoost(0.4f);
        } else if (lower.contains("audiophile") || lower.contains("signature")) {
            targetBandGainsDb[0] = 4.5f;
            targetBandGainsDb[1] = 3.5f;
            targetBandGainsDb[2] = 1.5f;
            targetBandGainsDb[3] = -1.0f;
            targetBandGainsDb[4] = -0.5f;
            targetBandGainsDb[5] = 1.0f;
            targetBandGainsDb[6] = 2.5f;
            targetBandGainsDb[7] = 3.0f;
            targetBandGainsDb[8] = 4.0f;
            targetBandGainsDb[9] = 4.5f;
            setBassBoost(0.35f);
        }

        applyTargetBandGainsToNative();
    }

    /**
     * Calculates headroom compensation required when positive EQ/BassBoost gains are active
     * to prevent digital inter-sample clipping on downstream Bluetooth encoders.
     */
    private float computeHeadroomCompensationDb() {
        float maxPositiveGain = 0.0f;
        for (float g : targetBandGainsDb) {
            if (g > maxPositiveGain) maxPositiveGain = g;
        }
        if (bassBoostStrength > 0.01f) {
            maxPositiveGain = Math.max(maxPositiveGain, bassBoostStrength * 6.0f);
        }
        return maxPositiveGain > 0.5f ? (maxPositiveGain * 0.65f) : 0.0f;
    }

    private void updateHardwarePreamp() {
        if (loudnessEnhancer == null) return;
        try {
            float headroomOffset = computeHeadroomCompensationDb();
            float effectiveGain = Math.max(-12.0f, Math.min(12.0f, preampGainDb - headroomOffset));
            loudnessEnhancer.setEnabled(isEnabled && Math.abs(effectiveGain) > 0.1f);
            loudnessEnhancer.setTargetGain((int) Math.round(effectiveGain * 100)); // in mB
        } catch (Exception e) {
            Log.w(TAG, "Error updating hardware preamp: " + e.getMessage());
        }
    }

    /**
     * Sets BassBoost strength (0.0 to 1.0).
     */
    public synchronized void setBassBoost(float strength) {
        this.bassBoostStrength = Math.max(0.0f, Math.min(1.0f, strength));
        if (bassBoost != null) {
            try {
                bassBoost.setEnabled(isEnabled && bassBoostStrength > 0.01f);
                if (bassBoost.getStrengthSupported()) {
                    bassBoost.setStrength((short) Math.round(bassBoostStrength * 1000));
                }
            } catch (Exception e) {
                Log.w(TAG, "Error setting bass boost strength: " + e.getMessage());
            }
        }
        updateHardwarePreamp();
    }

    /**
     * Sets Virtualizer stereo widening strength (0.0 to 1.0).
     */
    public synchronized void setVirtualizer(float strength) {
        this.virtualizerStrength = Math.max(0.0f, Math.min(1.0f, strength));
        if (virtualizer != null) {
            try {
                virtualizer.setEnabled(isEnabled && virtualizerStrength > 0.01f);
                if (virtualizer.getStrengthSupported()) {
                    virtualizer.setStrength((short) Math.round(virtualizerStrength * 1000));
                }
            } catch (Exception e) {
                Log.w(TAG, "Error setting virtualizer strength: " + e.getMessage());
            }
        }
    }

    /**
     * Sets preamp gain in dB (-12 to +12 dB) using hardware LoudnessEnhancer.
     */
    public synchronized void setPreamp(float gainDb) {
        this.preampGainDb = Math.max(-12.0f, Math.min(12.0f, gainDb));
        updateHardwarePreamp();
    }

    /**
     * Generates a comprehensive report of active hardware effects and capabilities.
     */
    public synchronized JSObject getCapabilities() {
        JSObject ret = new JSObject();
        ret.put("isEqualizerSupported", isEqSupported);
        ret.put("isBassBoostSupported", isBassBoostSupported);
        ret.put("isVirtualizerSupported", isVirtualizerSupported);
        ret.put("isLoudnessSupported", isLoudnessSupported);
        ret.put("isEnabled", isEnabled);
        ret.put("audioSessionId", activeAudioSessionId);
        ret.put("currentPreset", currentPresetName);
        ret.put("bassBoostStrength", bassBoostStrength);
        ret.put("virtualizerStrength", virtualizerStrength);
        ret.put("preampGainDb", preampGainDb);

        float headroom = computeHeadroomCompensationDb();
        ret.put("headroomCompensationDb", headroom);
        ret.put("effectivePreampDb", Math.max(-12.0f, Math.min(12.0f, preampGainDb - headroom)));
        ret.put("clippingPreventionActive", headroom > 0.1f);

        if (lastError != null) {
            ret.put("initError", lastError);
        }

        // Add 10-band target gains
        JSArray bandsArray = new JSArray();
        try {
            for (float g : targetBandGainsDb) {
                bandsArray.put((double) g);
            }
        } catch (Exception ignored) {}
        ret.put("bandGainsDb", bandsArray);

        // Native Equalizer hardware details
        if (equalizer != null) {
            try {
                short numBands = equalizer.getNumberOfBands();
                ret.put("nativeBandCount", numBands);

                short[] range = equalizer.getBandLevelRange();
                ret.put("nativeMinLevelDb", range[0] / 100.0);
                ret.put("nativeMaxLevelDb", range[1] / 100.0);

                JSArray centerFreqs = new JSArray();
                JSArray currentLevels = new JSArray();
                for (short b = 0; b < numBands; b++) {
                    centerFreqs.put(equalizer.getCenterFreq(b) / 1000); // Hz
                    currentLevels.put(equalizer.getBandLevel(b) / 100.0); // dB
                }
                ret.put("nativeCenterFreqsHz", centerFreqs);
                ret.put("nativeBandLevelsDb", currentLevels);

                short numPresets = equalizer.getNumberOfPresets();
                JSArray presetsArray = new JSArray();
                for (short p = 0; p < numPresets; p++) {
                    presetsArray.put(equalizer.getPresetName(p));
                }
                ret.put("nativePresets", presetsArray);
            } catch (Exception e) {
                Log.w(TAG, "Error querying native equalizer details: " + e.getMessage());
            }
        } else {
            ret.put("nativeBandCount", 0);
        }

        return ret;
    }

    private void releaseEffectsOnly() {
        if (equalizer != null) {
            try { equalizer.release(); } catch (Exception ignored) {}
            equalizer = null;
        }
        if (bassBoost != null) {
            try { bassBoost.release(); } catch (Exception ignored) {}
            bassBoost = null;
        }
        if (virtualizer != null) {
            try { virtualizer.release(); } catch (Exception ignored) {}
            virtualizer = null;
        }
        if (loudnessEnhancer != null) {
            try { loudnessEnhancer.release(); } catch (Exception ignored) {}
            loudnessEnhancer = null;
        }
    }

    /**
     * Completely releases all audio effect resources.
     */
    public synchronized void release() {
        releaseEffectsOnly();
        activeAudioSessionId = 0;
        isEqSupported = false;
        Log.i(TAG, "AuraAudioEffectsManager released");
    }
}
