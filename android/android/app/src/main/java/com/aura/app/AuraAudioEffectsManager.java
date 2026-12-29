package com.aura.app;

import android.content.Context;
import android.media.AudioFormat;
import android.media.audiofx.DynamicsProcessing;
import android.media.audiofx.Virtualizer;
import android.os.Build;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.util.Arrays;

/**
 * AuraAudioEffectsManager
 *
 * Pure Float32 Android DynamicsProcessing DSP engine bound directly to
 * Media3 ExoPlayer's active audio session via Player.Listener.onAudioSessionIdChanged.
 *
 * Stage architecture:
 * - Stage 1 (PreEQ / MBC): Disabled to preserve mastered 320 kbps transient dynamics
 * - Stage 2 (5-Band Post-EQ): 60 Hz, 230 Hz, 910 Hz, 3.6 kHz, 14 kHz (plus low-band bass boost)
 * - Stage 3 (Brickwall Limiter): -0.5 dBFS threshold, 10:1 ratio, 1 ms attack to eliminate clipping
 *
 * Legacy fixed-point Equalizer, BassBoost, and LoudnessEnhancer classes are completely removed.
 */
public class AuraAudioEffectsManager {

    private static final String TAG = "AuraAudioEffects";

    private Context context;
    private DynamicsProcessing dynamicsProcessing;
    private Virtualizer virtualizer;

    private int activeAudioSessionId = 0;
    private boolean isEnabled = true;

    // 5-band ISO center frequencies in Hz: [60, 230, 910, 3600, 14000]
    public static final int[] ISO_FREQUENCIES_HZ = {
            60, 230, 910, 3600, 14000
    };
    // Upper cutoff frequencies in Hz for DynamicsProcessing 5-band Post-EQ
    private static final float[] DP_CUTOFF_FREQS_HZ = {
            135.0f, 450.0f, 1800.0f, 7000.0f, 20000.0f
    };

    private static final float LIMITER_THRESHOLD_DB = -0.5f;
    private static final float LIMITER_RATIO = 10.0f;
    private static final float LIMITER_ATTACK_MS = 1.0f;
    private static final float LIMITER_RELEASE_MS = 60.0f;

    // Stored target parameters for persistence across session recreation & track transitions
    private final float[] targetBandGainsDb = new float[5];
    private final float[] lastDpBandGains = new float[5];
    private float lastDpInputGain = Float.NaN;
    private boolean dpInitialized = false;

    private String currentPresetName = "Original";
    private String currentIntensity = "balanced"; // "low" | "balanced" | "high"
    private String currentQualityTier = "HIGH";   // "AUTO" | "90" | "160" | "320" | "HIGH"
    private boolean isBitPerfectBypass = false;
    private boolean loudnessNormalizationEnabled = false;
    private float bassBoostStrength = 0.0f;       // 0.0 to 0.50 -> Post-EQ 60 Hz gain
    private float virtualizerStrength = 0.0f;     // 0.0 to 1.0
    private float preampGainDb = 0.0f;            // -6.0 to +4.0 dB float32 input stage

    private boolean isDynamicsProcessingSupported = false;
    private boolean isVirtualizerSupported = false;
    private boolean isBinauralForced = false;
    private String lastError = null;

    public AuraAudioEffectsManager() {
        this(null);
    }

    public AuraAudioEffectsManager(Context context) {
        this.context = context;
        Arrays.fill(targetBandGainsDb, 0.0f);
    }

    public void setContext(Context context) {
        this.context = context;
    }

    /**
     * Attaches Float32 DynamicsProcessing (5-band Post-EQ + brickwall Limiter) directly
     * to ExoPlayer's audio session ID from onAudioSessionIdChanged().
     */
    public synchronized void attachToSession(int audioSessionId) {
        if (audioSessionId <= 0) {
            Log.w(TAG, "Ignoring invalid audio session ID: " + audioSessionId);
            return;
        }

        if (audioSessionId == activeAudioSessionId && dynamicsProcessing != null) {
            Log.d(TAG, "Already attached to audio session: " + audioSessionId);
            return;
        }

        Log.i(TAG, "Attaching DynamicsProcessing to audio session ID: " + audioSessionId);
        releaseEffectsOnly();
        this.activeAudioSessionId = audioSessionId;
        this.lastError = null;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try {
                DynamicsProcessing.Config.Builder dpBuilder = new DynamicsProcessing.Config.Builder(
                        DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION,
                        2,
                        false, 0,  // Pre-EQ disabled (zero unrequested coloration)
                        true, 1,   // 1-band Broadband MBC (disabled until loudness normalization is enabled)
                        true, 5,   // 5-band Float32 Post-EQ (60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz)
                        true       // Brickwall Limiter stage (-0.5 dBFS threshold)
                );
                dpBuilder.setPreferredFrameDuration(10.0f);
                DynamicsProcessing.Config dpConfig = dpBuilder.build();
                dynamicsProcessing = new DynamicsProcessing(0, audioSessionId, dpConfig);
                dynamicsProcessing.setEnabled(false);
                isDynamicsProcessingSupported = true;
                Log.i(TAG, "Float32 DynamicsProcessing (5-band Post-EQ + -0.5 dB Limiter) bound to session " + audioSessionId);
            } catch (Throwable t) {
                isDynamicsProcessingSupported = false;
                dynamicsProcessing = null;
                lastError = "DynamicsProcessing init failed: " + t.getMessage();
                Log.w(TAG, lastError);
            }
        } else {
            isDynamicsProcessingSupported = false;
            lastError = "DynamicsProcessing requires Android 9 (API 28)+";
            Log.w(TAG, lastError);
        }

        // Optional binaural virtualizer for Spatial/3D mode only
        try {
            virtualizer = new Virtualizer(0, audioSessionId);
            virtualizer.setEnabled(false);
            isVirtualizerSupported = true;
        } catch (Exception e) {
            isVirtualizerSupported = false;
            virtualizer = null;
        }

        // Write Post-EQ & Limiter parameters BEFORE enabling DynamicsProcessing
        applyAllParametersToNative();
    }

    /**
     * Checks whether Post-EQ + Limiter should be bypassed (`dynamicsProcessing.setEnabled(false)`).
     * True when EQ is turned OFF, bypass preset is active, or all EQ/bass/preamp gains are flat (0 dB),
     * ensuring 100% identical volume and clarity between EQ ON (0 dB flat) and EQ OFF.
     */
    private boolean isPostEqBypassed() {
        if (isBitPerfectBypass) {
            return true;
        }
        boolean eqExplicitOff = !isEnabled;
        if (eqExplicitOff && !loudnessNormalizationEnabled) {
            return true;
        }
        if (currentPresetName != null) {
            String lower = currentPresetName.trim().toLowerCase();
            if (lower.equals("bypass") || lower.equals("clean") || lower.equals("bitperfect") || lower.equals("bit-perfect")) {
                return !loudnessNormalizationEnabled;
            }
        }
        if (loudnessNormalizationEnabled) {
            return false;
        }
        for (float g : targetBandGainsDb) {
            if (Math.abs(g) > 0.05f) return false;
        }
        return !(bassBoostStrength > 0.02f || Math.abs(preampGainDb) > 0.1f);
    }

    private boolean isEqBandsActive() {
        if (!isEnabled || isBitPerfectBypass) {
            return false;
        }
        if (currentPresetName != null) {
            String lower = currentPresetName.trim().toLowerCase();
            if (lower.equals("bypass") || lower.equals("clean") || lower.equals("bitperfect") || lower.equals("bit-perfect")) {
                return false;
            }
        }
        for (float g : targetBandGainsDb) {
            if (Math.abs(g) > 0.05f) return true;
        }
        return bassBoostStrength > 0.02f || Math.abs(preampGainDb) > 0.1f;
    }

    private boolean isSpatialVirtualizerBypassed() {
        if (isBitPerfectBypass) return true;
        if (currentPresetName != null) {
            String lower = currentPresetName.trim().toLowerCase();
            if (lower.equals("bypass") || lower.equals("clean") || lower.equals("bitperfect") || lower.equals("bit-perfect")) {
                return true;
            }
        }
        return virtualizerStrength <= 0.01f;
    }

    private void configureVirtualizerMode() {
        if (virtualizer == null) return;
        try {
            boolean binauralSupported = virtualizer.canVirtualize(
                    AudioFormat.CHANNEL_OUT_STEREO,
                    Virtualizer.VIRTUALIZATION_MODE_BINAURAL
            );
            if (binauralSupported) {
                virtualizer.forceVirtualizationMode(Virtualizer.VIRTUALIZATION_MODE_BINAURAL);
                isBinauralForced = true;
            } else {
                isBinauralForced = false;
            }
        } catch (Exception e) {
            isBinauralForced = false;
        }
    }

    public synchronized void setEnabled(boolean enabled) {
        this.isEnabled = enabled;
        applyAllParametersToNative();
    }

    public synchronized void applyAudioEffects(
            boolean enabled,
            String presetName,
            String intensity,
            float[] gainsDb,
            float bassStrength,
            float virtStrength,
            float preampDb
    ) {
        applyAudioEffects(
                enabled,
                presetName,
                intensity,
                gainsDb,
                bassStrength,
                virtStrength,
                preampDb,
                currentQualityTier,
                !enabled && "bypass".equalsIgnoreCase(presetName)
        );
    }

    public synchronized void applyAudioEffects(
            boolean enabled,
            String presetName,
            String intensity,
            float[] gainsDb,
            float bassStrength,
            float virtStrength,
            float preampDb,
            String qualityTier,
            boolean bitPerfect
    ) {
        this.isEnabled = enabled;
        this.isBitPerfectBypass = bitPerfect;
        if (qualityTier != null && !qualityTier.trim().isEmpty()) {
            this.currentQualityTier = qualityTier.trim().toUpperCase();
        }
        if (presetName != null && !presetName.trim().isEmpty()) {
            this.currentPresetName = presetName.trim();
        }
        if (intensity != null && !intensity.trim().isEmpty()) {
            this.currentIntensity = intensity.trim().toLowerCase();
        }
        if (gainsDb != null && gainsDb.length > 0) {
            for (int i = 0; i < targetBandGainsDb.length; i++) {
                float raw = i < gainsDb.length ? gainsDb[i] : 0.0f;
                targetBandGainsDb[i] = Math.max(-10.0f, Math.min(10.0f, raw));
            }
        }
        this.bassBoostStrength = Math.max(0.0f, Math.min(0.50f, bassStrength));
        this.virtualizerStrength = Math.max(0.0f, Math.min(1.0f, virtStrength));
        this.preampGainDb = Math.max(-6.0f, Math.min(4.0f, preampDb));
        applyAllParametersToNative();
    }

    public synchronized void setQualityTier(String tier, boolean bitPerfect) {
        if (tier != null && !tier.trim().isEmpty()) {
            this.currentQualityTier = tier.trim().toUpperCase();
        }
        this.isBitPerfectBypass = bitPerfect;
        applyAllParametersToNative();
    }

    public synchronized void setLoudnessNormalization(boolean enabled) {
        this.loudnessNormalizationEnabled = enabled;
        applyAllParametersToNative();
    }

    private synchronized void applyAllParametersToNative() {
        applyPostEqAndLimiterToNative();
        updateHardwareVirtualizer();
    }

    public synchronized boolean isEnabled() {
        return isEnabled;
    }

    public synchronized int getActiveAudioSessionId() {
        return activeAudioSessionId;
    }

    public synchronized void setBandGains(float[] gainsDb) {
        if (gainsDb == null || gainsDb.length == 0) return;

        boolean hasNonZero = false;
        for (int i = 0; i < Math.min(gainsDb.length, targetBandGainsDb.length); i++) {
            targetBandGainsDb[i] = Math.max(-10.0f, Math.min(10.0f, gainsDb[i]));
            if (Math.abs(targetBandGainsDb[i]) > 0.05f) {
                hasNonZero = true;
            }
        }

        if (hasNonZero && currentPresetName != null) {
            String lower = currentPresetName.toLowerCase();
            if ("original".equals(lower) || "bypass".equals(lower) || "flat".equals(lower)) {
                currentPresetName = "Custom Curve";
            }
        }

        applyPostEqAndLimiterToNative();
    }

    public synchronized void setBandGain(int index, float gainDb) {
        if (index >= 0 && index < targetBandGainsDb.length) {
            targetBandGainsDb[index] = Math.max(-10.0f, Math.min(10.0f, gainDb));
            if (Math.abs(gainDb) > 0.05f && currentPresetName != null) {
                String lower = currentPresetName.toLowerCase();
                if ("original".equals(lower) || "bypass".equals(lower) || "flat".equals(lower)) {
                    currentPresetName = "Custom Curve";
                }
            }
            applyPostEqAndLimiterToNative();
        }
    }

    private synchronized void applyPostEqAndLimiterToNative() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P || dynamicsProcessing == null) {
            return;
        }

        boolean dpActive = !isPostEqBypassed();
        boolean eqBandsActive = isEqBandsActive();
        boolean mbcActive = loudnessNormalizationEnabled && !isBitPerfectBypass;

        try {
            float inputGain = eqBandsActive ? Math.max(-6.0f, Math.min(4.0f, preampGainDb)) : 0.0f;
            if (!dpInitialized || Math.abs(lastDpInputGain - inputGain) > 0.05f) {
                dynamicsProcessing.setInputGainAllChannelsTo(inputGain);
                lastDpInputGain = inputGain;
            }

            // 1-band Broadband MBC Stage (Sound Check Loudness Leveling when enabled)
            DynamicsProcessing.MbcBand mbcBand = new DynamicsProcessing.MbcBand(
                    mbcActive,
                    20000.0f,
                    15.0f,   // 15ms soft attack
                    160.0f,  // 160ms musical release
                    mbcActive ? 2.2f : 1.0f,
                    mbcActive ? -16.0f : 0.0f,
                    6.0f,    // 6 dB soft knee
                    -75.0f,
                    1.0f,
                    0.0f,
                    mbcActive ? 1.2f : 0.0f
            );
            dynamicsProcessing.setMbcBandAllChannelsTo(0, mbcBand);

            // 5-band Float32 Post-EQ (60 Hz, 230 Hz, 910 Hz, 3.6 kHz, 14 kHz)
            float bassExtraDb = (eqBandsActive && bassBoostStrength > 0.01f) ? (bassBoostStrength * 7.0f) : 0.0f;
            for (int b = 0; b < 5; b++) {
                float bandDb = eqBandsActive ? targetBandGainsDb[b] : 0.0f;
                if (eqBandsActive && b == 0 && bassExtraDb > 0.05f) {
                    bandDb = Math.min(11.0f, bandDb + bassExtraDb);
                }
                bandDb = Math.max(-10.0f, Math.min(11.0f, bandDb));

                if (!dpInitialized || Math.abs(lastDpBandGains[b] - bandDb) > 0.05f) {
                    DynamicsProcessing.EqBand eqBand = new DynamicsProcessing.EqBand(
                            eqBandsActive && Math.abs(bandDb) > 0.05f,
                            DP_CUTOFF_FREQS_HZ[b],
                            bandDb
                    );
                    dynamicsProcessing.setPostEqBandAllChannelsTo(b, eqBand);
                    lastDpBandGains[b] = bandDb;
                }
            }

            // Brickwall anti-clipping Limiter at -0.5 dB threshold
            if (!dpInitialized) {
                DynamicsProcessing.Limiter limiter = new DynamicsProcessing.Limiter(
                        true,
                        true,
                        0,
                        LIMITER_ATTACK_MS,
                        LIMITER_RELEASE_MS,
                        LIMITER_RATIO,
                        LIMITER_THRESHOLD_DB,
                        0.0f
                );
                dynamicsProcessing.setLimiterAllChannelsTo(limiter);
                dpInitialized = true;
            }

            if (dynamicsProcessing.getEnabled() != dpActive) {
                dynamicsProcessing.setEnabled(dpActive);
            }
        } catch (Throwable t) {
            Log.w(TAG, "DynamicsProcessing update notice: " + t.getMessage());
            try {
                dynamicsProcessing.setEnabled(false);
            } catch (Throwable ignored) {}
            isDynamicsProcessingSupported = false;
            lastError = "DynamicsProcessing apply error: " + t.getMessage();
        }
    }

    public synchronized void setPreset(String presetName) {
        if (presetName == null || presetName.trim().isEmpty()) return;
        this.currentPresetName = presetName.trim();

        String lower = currentPresetName.toLowerCase();
        float multiplier = getIntensityMultiplier();

        if (lower.equals("bypass") || lower.equals("clean") || lower.equals("bitperfect") || lower.equals("bit-perfect")) {
            Arrays.fill(targetBandGainsDb, 0.0f);
            this.bassBoostStrength = 0.0f;
            this.virtualizerStrength = 0.0f;
            this.preampGainDb = 0.0f;
            applyAllParametersToNative();
            return;
        }

        if (lower.contains("custom") || lower.contains("user") || lower.contains("parametric")) {
            applyAllParametersToNative();
            return;
        }

        if (lower.equals("original") || lower.equals("flat") || lower.equals("normal") || lower.equals("reference")) {
            Arrays.fill(targetBandGainsDb, 0.0f);
        } else if (lower.contains("classical")) {
            scaleBands(new float[] { 5.0f, 3.0f, -2.0f, 3.0f, 4.0f }, multiplier);
        } else if (lower.contains("dance") || lower.contains("edm")) {
            scaleBands(new float[] { 7.0f, 4.0f, 1.0f, 4.0f, 5.0f }, multiplier);
        } else if (lower.contains("folk")) {
            scaleBands(new float[] { 3.0f, 2.0f, 0.0f, 2.0f, -1.0f }, multiplier);
        } else if (lower.contains("heavy metal") || lower.contains("metal")) {
            scaleBands(new float[] { 6.0f, 2.0f, -2.0f, 4.0f, 3.0f }, multiplier);
        } else if (lower.contains("hip hop") || lower.contains("hiphop") || lower.contains("rap")) {
            scaleBands(new float[] { 8.0f, 5.0f, -1.0f, 2.0f, 3.0f }, multiplier);
        } else if (lower.contains("jazz")) {
            scaleBands(new float[] { 4.0f, 3.0f, -2.0f, 3.0f, 4.0f }, multiplier);
        } else if (lower.contains("pop")) {
            scaleBands(new float[] { 2.0f, 4.0f, 6.0f, 3.0f, -2.0f }, multiplier);
        } else if (lower.contains("rock")) {
            scaleBands(new float[] { 6.0f, 4.0f, -1.0f, 3.0f, 5.0f }, multiplier);
        } else if (lower.contains("sub-bass") || lower.contains("heavyweight")) {
            scaleBands(new float[] { 9.5f, 6.5f, 0.0f, 1.0f, 1.5f }, multiplier);
        } else if (lower.contains("deep bass") || lower.contains("bass")) {
            scaleBands(new float[] { 7.0f, 5.0f, 0.0f, 1.0f, 1.5f }, multiplier);
        } else if (lower.contains("vocal clarity") || lower.contains("vocal") || lower.contains("voice")) {
            scaleBands(new float[] { -2.5f, -1.0f, 3.5f, 4.0f, 1.0f }, multiplier);
        } else if (lower.contains("instrument detail") || lower.contains("instrument") || lower.contains("detail")) {
            scaleBands(new float[] { 1.5f, 1.0f, 2.0f, 3.5f, 5.0f }, multiplier);
        } else if (lower.contains("immersive") || lower.contains("spatial") || lower.contains("3d")) {
            scaleBands(new float[] { 2.5f, 1.5f, 1.0f, 2.5f, 4.0f }, multiplier);
            setVirtualizer(0.75f);
        } else {
            scaleBands(new float[] { 6.0f, 3.5f, -1.0f, 2.5f, 3.5f }, multiplier);
        }

        applyAllParametersToNative();
    }

    private void scaleBands(float[] baseBands, float multiplier) {
        for (int i = 0; i < Math.min(baseBands.length, targetBandGainsDb.length); i++) {
            targetBandGainsDb[i] = Math.max(-10.0f, Math.min(10.0f, baseBands[i] * multiplier));
        }
    }

    public synchronized void setIntensity(String intensity) {
        if (intensity == null) return;
        this.currentIntensity = intensity.toLowerCase().trim();
        if (!isPostEqBypassed()) {
            setPreset(this.currentPresetName);
        }
    }

    private float getIntensityMultiplier() {
        if ("low".equalsIgnoreCase(currentIntensity)) return 0.5f;
        if ("high".equalsIgnoreCase(currentIntensity)) return 1.4f;
        return 1.0f;
    }

    private void updateHardwareVirtualizer() {
        if (virtualizer == null) return;
        try {
            boolean active = !isSpatialVirtualizerBypassed();
            if (active && !isBinauralForced) {
                configureVirtualizerMode();
            }
            if (virtualizer.getStrengthSupported()) {
                virtualizer.setStrength(active ? (short) Math.round(virtualizerStrength * 1000) : (short) 0);
            }
            boolean prevEnabled = virtualizer.getEnabled();
            if (prevEnabled != active) {
                virtualizer.setEnabled(active);
                Log.i(TAG, "Virtualizer " + (active ? "ENABLED (binauralForced=" + isBinauralForced + ", strength=" + Math.round(virtualizerStrength * 100) + "%)" : "DISABLED"));
            }
        } catch (Exception e) {
            Log.w(TAG, "Error setting virtualizer strength: " + e.getMessage());
        }
    }

    public synchronized void setBassBoost(float strength) {
        this.bassBoostStrength = Math.max(0.0f, Math.min(0.50f, strength));
        applyPostEqAndLimiterToNative();
    }

    public synchronized void setVirtualizer(float strength) {
        this.virtualizerStrength = Math.max(0.0f, Math.min(1.0f, strength));
        updateHardwareVirtualizer();
    }

    public synchronized void setPreamp(float gainDb) {
        this.preampGainDb = Math.max(-6.0f, Math.min(4.0f, gainDb));
        applyAllParametersToNative();
    }

    public JSObject getSpatializerStatus() {
        boolean binauralActive = isBinauralForced && virtualizerStrength > 0.01f;
        if (context == null) {
            JSObject spatial = new JSObject();
            spatial.put("supported", false);
            spatial.put("available", false);
            spatial.put("enabled", false);
            spatial.put("immersiveLevel", 0);
            spatial.put("spatializationMode", 0);
            spatial.put("spatializationLevel", 0);
            spatial.put("headTrackingSupported", false);
            spatial.put("canSpatializeMusic", false);
            spatial.put("binauralVirtualizationActive", binauralActive);
            spatial.put("supportedChannelMasks", new JSArray());
            return spatial;
        }

        try {
            SpatialAudioHelper helper = new SpatialAudioHelper(context);
            return helper.toJSObject(binauralActive);
        } catch (Throwable t) {
            Log.d(TAG, "Spatializer query notice: " + t.getMessage());
            JSObject fallback = new JSObject();
            fallback.put("supported", false);
            fallback.put("available", false);
            fallback.put("enabled", false);
            fallback.put("immersiveLevel", 0);
            fallback.put("spatializationMode", 0);
            fallback.put("spatializationLevel", 0);
            fallback.put("headTrackingSupported", false);
            fallback.put("canSpatializeMusic", false);
            fallback.put("binauralVirtualizationActive", binauralActive);
            fallback.put("supportedChannelMasks", new JSArray());
            return fallback;
        }
    }

    public synchronized JSObject getCapabilities() {
        boolean dpActive = !isPostEqBypassed() && isDynamicsProcessingSupported && dynamicsProcessing != null;
        JSObject ret = new JSObject();
        ret.put("isEqualizerSupported", isDynamicsProcessingSupported);
        ret.put("isBassBoostSupported", isDynamicsProcessingSupported);
        ret.put("isVirtualizerSupported", isVirtualizerSupported);
        ret.put("isLoudnessSupported", isDynamicsProcessingSupported);
        ret.put("loudnessNormalizationEnabled", loudnessNormalizationEnabled && !isBitPerfectBypass);
        ret.put("isEnabled", dpActive);
        ret.put("audioSessionId", activeAudioSessionId);
        ret.put("currentPreset", currentPresetName);
        ret.put("intensity", currentIntensity);
        ret.put("bassBoostStrength", bassBoostStrength);
        ret.put("virtualizerStrength", virtualizerStrength);
        ret.put("preampGainDb", preampGainDb);

        ret.put("headroomCompensationDb", 0.0);
        ret.put("effectivePreampDb", Math.max(-6.0f, Math.min(4.0f, preampGainDb)));
        ret.put("clippingPreventionActive", dpActive);
        ret.put("isDynamicsProcessingSupported", isDynamicsProcessingSupported);
        ret.put("dspEngine", isDynamicsProcessingSupported ? "DynamicsProcessing Float32 Post-EQ + Brickwall Limiter (-0.5 dB)" : "Unavailable (< API 28)");
        ret.put("limiterActive", dpActive);
        ret.put("limiterThresholdDb", LIMITER_THRESHOLD_DB);
        ret.put("limiterRatio", LIMITER_RATIO);
        ret.put("isOriginalBypassed", isPostEqBypassed());
        ret.put("systemEqBypassed", isPostEqBypassed());

        ret.put("isBinauralForced", isBinauralForced);
        ret.put("virtualizationMode", isBinauralForced ? "BINAURAL" : (virtualizerStrength > 0.01f ? "TRANSAURAL" : "OFF"));
        ret.put("spatializer", getSpatializerStatus());

        if (lastError != null) {
            ret.put("initError", lastError);
        }

        JSArray bandsArray = new JSArray();
        try {
            for (float g : targetBandGainsDb) {
                bandsArray.put((double) g);
            }
        } catch (Exception ignored) {}
        ret.put("bandGainsDb", bandsArray);

        if (isDynamicsProcessingSupported) {
            ret.put("nativeBandCount", ISO_FREQUENCIES_HZ.length);
            ret.put("nativeMinLevelDb", -10.0);
            ret.put("nativeMaxLevelDb", 11.0);
            JSArray centerFreqs = new JSArray();
            JSArray currentLevels = new JSArray();
            try {
                for (int b = 0; b < ISO_FREQUENCIES_HZ.length; b++) {
                    centerFreqs.put(ISO_FREQUENCIES_HZ[b]);
                    currentLevels.put((double) lastDpBandGains[b]);
                }
            } catch (Exception ignored) {}
            ret.put("nativeCenterFreqsHz", centerFreqs);
            ret.put("nativeBandLevelsDb", currentLevels);
        } else {
            ret.put("nativeBandCount", 0);
        }

        return ret;
    }

    private void releaseEffectsOnly() {
        dpInitialized = false;
        lastDpInputGain = Float.NaN;
        Arrays.fill(lastDpBandGains, 0.0f);
        if (dynamicsProcessing != null) {
            try { dynamicsProcessing.setEnabled(false); } catch (Throwable ignored) {}
            try { dynamicsProcessing.release(); } catch (Throwable ignored) {}
            dynamicsProcessing = null;
        }
        if (virtualizer != null) {
            try { virtualizer.setEnabled(false); } catch (Throwable ignored) {}
            try { virtualizer.release(); } catch (Throwable ignored) {}
            virtualizer = null;
        }
    }

    /**
     * Releases all DynamicsProcessing & Virtualizer resources cleanly (invoked in AuraPlaybackService.onDestroy()).
     */
    public synchronized void release() {
        releaseEffectsOnly();
        activeAudioSessionId = 0;
        isDynamicsProcessingSupported = false;
        Log.i(TAG, "AuraAudioEffectsManager DynamicsProcessing released");
    }
}
