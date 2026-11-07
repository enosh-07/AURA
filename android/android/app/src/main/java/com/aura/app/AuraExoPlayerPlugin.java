package com.aura.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import androidx.core.content.ContextCompat;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * AuraExoPlayerPlugin
 *
 * Dedicated Capacitor Plugin bridging AndroidX Media3 ExoPlayer & MediaSession
 * to the AURA Mobile React application.
 */
@CapacitorPlugin(name = "AuraExoPlayer")
public class AuraExoPlayerPlugin extends Plugin {

    private static final String TAG = "AuraExoPlayerPlugin";
    private static AuraExoPlayerPlugin activeInstance;
    private static volatile boolean isExplicitlyLoading = false;

    private Handler mainHandler;
    private Runnable progressRunnable;
    private boolean isProgressTracking = false;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
        mainHandler = new Handler(Looper.getMainLooper());
        ensureServiceStarted();
        Log.i(TAG, "AuraExoPlayerPlugin loaded");
    }

    private void ensureServiceStarted() {
        Context ctx = getContext();
        if (ctx != null) {
            try {
                Intent intent = new Intent(ctx, AuraPlaybackService.class);
                ctx.startService(intent);
            } catch (Exception e) {
                Log.w(TAG, "Could not start AuraPlaybackService: " + e.getMessage());
            }
        }
    }

    private ExoPlayer getPlayer() {
        AuraPlaybackService service = AuraPlaybackService.getInstance();
        return service != null ? service.getPlayer() : null;
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("available", true);
        ret.put("engine", "AndroidX Media3 ExoPlayer");
        ret.put("version", "1.5.1");
        call.resolve(ret);
    }

    @PluginMethod
    public void load(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("Audio URL is required");
            return;
        }

        String mediaId = call.getString("mediaId", call.getString("trackId", url));
        String title = call.getString("title", "Unknown Title");
        String artist = call.getString("artist", "Unknown Artist");
        String album = call.getString("album", "AURA Master");
        String artwork = call.getString("artwork", null);
        long positionMs = call.getLong("positionMs", 0L);
        boolean autoplay = call.getBoolean("autoplay", true);

        ensureServiceStarted();

        mainHandler.post(() -> {
            ExoPlayer player = getPlayer();
            if (player == null) {
                // Retry once if service was just starting
                mainHandler.postDelayed(() -> {
                    ExoPlayer p2 = getPlayer();
                    if (p2 != null) {
                        loadIntoPlayer(p2, mediaId, url, title, artist, album, artwork, positionMs, autoplay, call);
                    } else {
                        call.reject("AuraPlaybackService player could not be initialized");
                    }
                }, 150);
                return;
            }
            loadIntoPlayer(player, mediaId, url, title, artist, album, artwork, positionMs, autoplay, call);
        });
    }

    private void loadIntoPlayer(
            ExoPlayer player,
            String mediaId,
            String url,
            String title,
            String artist,
            String album,
            String artwork,
            long positionMs,
            boolean autoplay,
            PluginCall call
    ) {
        try {
            isExplicitlyLoading = true;
            if (url == null || url.trim().isEmpty()) {
                isExplicitlyLoading = false;
                call.reject("Audio URL cannot be empty");
                return;
            }

            String finalUrl = url.trim();
            if (finalUrl.startsWith("/")) {
                finalUrl = "http://127.0.0.1:4000" + finalUrl;
            }

            MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
                    .setTitle(title)
                    .setArtist(artist)
                    .setAlbumTitle(album);

            if (artwork != null && !artwork.isEmpty()) {
                try {
                    metaBuilder.setArtworkUri(Uri.parse(artwork));
                } catch (Exception ignored) {}
            }

            MediaItem.Builder mediaItemBuilder = new MediaItem.Builder()
                    .setUri(Uri.parse(finalUrl))
                    .setMediaMetadata(metaBuilder.build());

            if (mediaId != null && !mediaId.isEmpty()) {
                mediaItemBuilder.setMediaId(mediaId);
            }
            MediaItem mediaItem = mediaItemBuilder.build();

            AuraPlaybackService service = AuraPlaybackService.getInstance();
            if (service != null) {
                service.startForegroundWithNotification(title, artist);
            }
            player.clearMediaItems();
            player.setMediaItem(mediaItem);
            player.prepare();

            if (positionMs > 0) {
                player.seekTo(positionMs);
            }

            if (autoplay) {
                player.play();
            }

            startProgressTracking();

            int currentSessionId = player.getAudioSessionId();
            if (currentSessionId > 0 && service != null && service.getAudioEffectsManager() != null) {
                service.getAudioEffectsManager().attachToSession(currentSessionId);
            }

            JSObject ret = new JSObject();
            ret.put("loaded", true);
            ret.put("mediaId", mediaId);
            ret.put("url", url);
            ret.put("audioSessionId", currentSessionId);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Error loading media into ExoPlayer: " + e.getMessage(), e);
            call.reject("Failed to load media item: " + e.getMessage());
        } finally {
            mainHandler.postDelayed(() -> {
                isExplicitlyLoading = false;
            }, 400);
        }
    }

    @PluginMethod
    public void setNextMediaItem(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.trim().isEmpty()) {
            call.reject("Next audio URL cannot be empty");
            return;
        }

        String mediaId = call.getString("mediaId", call.getString("trackId", url));
        String title = call.getString("title", "Upcoming Track");
        String artist = call.getString("artist", "Unknown Artist");
        String album = call.getString("album", "AURA Master");
        String artwork = call.getString("artwork", null);

        mainHandler.post(() -> {
            ExoPlayer player = getPlayer();
            if (player == null) {
                call.reject("Player not initialized");
                return;
            }

            try {
                String finalUrl = url.trim();
                if (finalUrl.startsWith("/")) {
                    finalUrl = "http://127.0.0.1:4000" + finalUrl;
                }

                MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
                        .setTitle(title)
                        .setArtist(artist)
                        .setAlbumTitle(album);

                if (artwork != null && !artwork.isEmpty()) {
                    try {
                        metaBuilder.setArtworkUri(Uri.parse(artwork));
                    } catch (Exception ignored) {}
                }

                MediaItem.Builder nextMediaItemBuilder = new MediaItem.Builder()
                        .setUri(Uri.parse(finalUrl))
                        .setMediaMetadata(metaBuilder.build());

                if (mediaId != null && !mediaId.isEmpty()) {
                    nextMediaItemBuilder.setMediaId(mediaId);
                }
                MediaItem nextMediaItem = nextMediaItemBuilder.build();

                // If playlist already has a lookahead item at index 1, replace it
                if (player.getMediaItemCount() > 1) {
                    player.removeMediaItem(1);
                }
                player.addMediaItem(nextMediaItem);
                Log.i(TAG, "Native ExoPlayer preloaded next track: " + title + " (mediaId: " + mediaId + ", playlist count: " + player.getMediaItemCount() + ")");

                JSObject ret = new JSObject();
                ret.put("preloaded", true);
                ret.put("mediaId", mediaId);
                ret.put("title", title);
                call.resolve(ret);
            } catch (Exception e) {
                Log.w(TAG, "Failed to preload next media item: " + e.getMessage());
                call.reject("Failed to preload next media item: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void setRepeatMode(PluginCall call) {
        String mode = call.getString("mode", "off");
        mainHandler.post(() -> {
            ExoPlayer player = getPlayer();
            if (player != null) {
                int repeatMode = Player.REPEAT_MODE_OFF;
                if ("one".equalsIgnoreCase(mode)) {
                    repeatMode = Player.REPEAT_MODE_ONE;
                } else if ("all".equalsIgnoreCase(mode)) {
                    repeatMode = Player.REPEAT_MODE_ALL;
                }
                player.setRepeatMode(repeatMode);
                JSObject ret = new JSObject();
                ret.put("repeatMode", mode);
                call.resolve(ret);
            } else {
                call.reject("Player not initialized");
            }
        });
    }

    @PluginMethod
    public void setShuffleModeEnabled(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", false);
        mainHandler.post(() -> {
            ExoPlayer player = getPlayer();
            if (player != null) {
                player.setShuffleModeEnabled(enabled != null && enabled);
                JSObject ret = new JSObject();
                ret.put("shuffleModeEnabled", enabled);
                call.resolve(ret);
            } else {
                call.reject("Player not initialized");
            }
        });
    }

    @PluginMethod
    public void play(PluginCall call) {
        mainHandler.post(() -> {
            ExoPlayer player = getPlayer();
            if (player != null) {
                player.play();
                startProgressTracking();
                AuraPlaybackService service = AuraPlaybackService.getInstance();
                if (service != null) {
                    service.updateForegroundNotification(true);
                }
                JSObject ret = new JSObject();
                ret.put("playing", true);
                call.resolve(ret);
            } else {
                call.reject("Player not initialized");
            }
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        mainHandler.post(() -> {
            ExoPlayer player = getPlayer();
            if (player != null) {
                player.pause();
                stopProgressTracking();
                AuraPlaybackService service = AuraPlaybackService.getInstance();
                if (service != null) {
                    service.updateForegroundNotification(false);
                }
                JSObject ret = new JSObject();
                ret.put("paused", true);
                call.resolve(ret);
            } else {
                call.reject("Player not initialized");
            }
        });
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        Long positionMs = call.getLong("positionMs");
        if (positionMs == null) {
            Integer posInt = call.getInt("positionMs");
            if (posInt != null) {
                positionMs = posInt.longValue();
            } else {
                Double posDouble = call.getDouble("positionMs");
                if (posDouble != null) {
                    positionMs = posDouble.longValue();
                }
            }
        }
        if (positionMs == null) {
            call.reject("positionMs is required");
            return;
        }

        final long targetMs = positionMs;
        mainHandler.post(() -> {
            ExoPlayer player = getPlayer();
            if (player != null) {
                player.seekTo(targetMs);
                emitProgress();
                JSObject ret = new JSObject();
                ret.put("seeked", true);
                ret.put("positionMs", targetMs);
                call.resolve(ret);
            } else {
                call.reject("Player not initialized");
            }
        });
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        Float volume = call.getFloat("volume");
        if (volume == null) {
            call.reject("volume is required (0.0 to 1.0)");
            return;
        }

        mainHandler.post(() -> {
            ExoPlayer player = getPlayer();
            if (player != null) {
                player.setVolume(Math.max(0.0f, Math.min(1.0f, volume)));
                JSObject ret = new JSObject();
                ret.put("volume", volume);
                call.resolve(ret);
            } else {
                call.reject("Player not initialized");
            }
        });
    }

    @PluginMethod
    public void setPlaybackSpeed(PluginCall call) {
        Float speed = call.getFloat("speed", 1.0f);
        mainHandler.post(() -> {
            ExoPlayer player = getPlayer();
            if (player != null) {
                player.setPlaybackSpeed(speed);
                JSObject ret = new JSObject();
                ret.put("speed", speed);
                call.resolve(ret);
            } else {
                call.reject("Player not initialized");
            }
        });
    }

    @PluginMethod
    public void getPlaybackStatus(PluginCall call) {
        mainHandler.post(() -> {
            ExoPlayer player = getPlayer();
            if (player != null) {
                JSObject ret = new JSObject();
                long cur = Math.max(0L, player.getCurrentPosition());
                long dur = Math.max(0L, player.getDuration());
                long buf = Math.max(0L, player.getBufferedPosition());
                ret.put("isPlaying", player.isPlaying());
                ret.put("currentTimeSec", cur / 1000.0);
                ret.put("durationSec", dur > 0 ? dur / 1000.0 : 0.0);
                ret.put("bufferedSec", buf / 1000.0);
                ret.put("bufferedAheadSec", Math.max(0.0, (buf - cur) / 1000.0));
                ret.put("playbackState", mapStateString(player.getPlaybackState()));
                ret.put("audioSessionId", player.getAudioSessionId());
                call.resolve(ret);
            } else {
                JSObject ret = new JSObject();
                ret.put("isPlaying", false);
                ret.put("currentTimeSec", 0);
                ret.put("durationSec", 0);
                ret.put("bufferedSec", 0);
                ret.put("bufferedAheadSec", 0);
                ret.put("playbackState", "IDLE");
                call.resolve(ret);
            }
        });
    }

    private static androidx.media3.common.Format latestAudioFormat;
    private static int latestAudioSessionId = 0;

    private AuraAudioEffectsManager getAudioEffectsManager() {
        AuraPlaybackService service = AuraPlaybackService.getInstance();
        if (service == null) return null;
        AuraAudioEffectsManager fx = service.getAudioEffectsManager();
        if (fx != null) {
            ExoPlayer player = service.getPlayer();
            if (player != null && player.getAudioSessionId() > 0) {
                if (fx.getActiveAudioSessionId() != player.getAudioSessionId()) {
                    fx.attachToSession(player.getAudioSessionId());
                }
            }
        }
        return fx;
    }

    @PluginMethod
    public void getEqualizerCapabilities(PluginCall call) {
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                call.resolve(fx.getCapabilities());
            } else {
                JSObject ret = new JSObject();
                ret.put("isEqualizerSupported", false);
                ret.put("isEnabled", false);
                ret.put("initError", "Playback service not started");
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void setEqualizerEnabled(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", true);
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                fx.setEnabled(enabled);
                JSObject ret = new JSObject();
                ret.put("enabled", enabled);
                call.resolve(ret);
            } else {
                call.reject("Audio effects manager unavailable");
            }
        });
    }

    @PluginMethod
    public void setEqualizerBands(PluginCall call) {
        com.getcapacitor.JSArray bandsArray = call.getArray("bands");
        if (bandsArray == null) {
            call.reject("bands array is required");
            return;
        }
        float[] gains = new float[bandsArray.length()];
        for (int i = 0; i < bandsArray.length(); i++) {
            try {
                gains[i] = (float) bandsArray.getDouble(i);
            } catch (Exception e) {
                gains[i] = 0.0f;
            }
        }
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                fx.setBandGains(gains);
                JSObject ret = new JSObject();
                ret.put("applied", true);
                call.resolve(ret);
            } else {
                call.reject("Audio effects manager unavailable");
            }
        });
    }

    @PluginMethod
    public void setEqualizerBandGain(PluginCall call) {
        Integer band = call.getInt("band");
        Double gain = call.getDouble("gainDb");
        if (band == null || gain == null) {
            call.reject("band and gainDb are required");
            return;
        }
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                fx.setBandGain(band, gain.floatValue());
                JSObject ret = new JSObject();
                ret.put("band", band);
                ret.put("gainDb", gain);
                call.resolve(ret);
            } else {
                call.reject("Audio effects manager unavailable");
            }
        });
    }

    @PluginMethod
    public void setEqualizerPreset(PluginCall call) {
        String preset = call.getString("preset");
        if (preset == null) {
            call.reject("preset name is required");
            return;
        }
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                fx.setPreset(preset);
                JSObject ret = new JSObject();
                ret.put("preset", preset);
                call.resolve(ret);
            } else {
                call.reject("Audio effects manager unavailable");
            }
        });
    }

    @PluginMethod
    public void setBassBoost(PluginCall call) {
        Double strength = call.getDouble("strength", 0.0);
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                fx.setBassBoost(strength.floatValue());
                JSObject ret = new JSObject();
                ret.put("strength", strength);
                call.resolve(ret);
            } else {
                call.reject("Audio effects manager unavailable");
            }
        });
    }

    @PluginMethod
    public void setVirtualizer(PluginCall call) {
        Double strength = call.getDouble("strength", 0.0);
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                fx.setVirtualizer(strength.floatValue());
                JSObject ret = new JSObject();
                ret.put("strength", strength);
                call.resolve(ret);
            } else {
                call.reject("Audio effects manager unavailable");
            }
        });
    }

    @PluginMethod
    public void setPreamp(PluginCall call) {
        Double gainDb = call.getDouble("gainDb", 0.0);
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                fx.setPreamp(gainDb.floatValue());
                JSObject ret = new JSObject();
                ret.put("gainDb", gainDb);
                call.resolve(ret);
            } else {
                call.reject("Audio effects manager unavailable");
            }
        });
    }

    @PluginMethod
    public void getAudioTrackAndDeviceFormat(PluginCall call) {
        mainHandler.post(() -> {
            JSObject ret = new JSObject();

            // 1. Live Decoded Audio Stream Format
            JSObject streamFormat = new JSObject();
            if (latestAudioFormat != null) {
                streamFormat.put("sampleMimeType", latestAudioFormat.sampleMimeType != null ? latestAudioFormat.sampleMimeType : "audio/mp4a-latm");
                streamFormat.put("codecs", latestAudioFormat.codecs != null ? latestAudioFormat.codecs : "mp4a.40.2");
                streamFormat.put("bitrate", latestAudioFormat.bitrate > 0 ? latestAudioFormat.bitrate / 1000 : -1);
                streamFormat.put("channelCount", latestAudioFormat.channelCount > 0 ? latestAudioFormat.channelCount : 2);
                streamFormat.put("sampleRate", latestAudioFormat.sampleRate > 0 ? latestAudioFormat.sampleRate : 44100);

                boolean isAtmos = "audio/eac3-joc".equalsIgnoreCase(latestAudioFormat.sampleMimeType) ||
                        (latestAudioFormat.channelCount > 2 && latestAudioFormat.codecs != null && latestAudioFormat.codecs.toLowerCase().contains("joc"));
                streamFormat.put("isDolbyAtmos", isAtmos);
            } else {
                streamFormat.put("sampleMimeType", "uninitialized");
                streamFormat.put("codecs", "uninitialized");
                streamFormat.put("bitrate", -1);
                streamFormat.put("channelCount", 2);
                streamFormat.put("sampleRate", 44100);
                streamFormat.put("isDolbyAtmos", false);
            }
            ret.put("streamFormat", streamFormat);

            // 2. Platform & Hardware Audio Capabilities
            JSObject deviceCaps = new JSObject();
            deviceCaps.put("deviceModel", Build.MANUFACTURER + " " + Build.MODEL);
            deviceCaps.put("androidVersion", Build.VERSION.RELEASE);
            deviceCaps.put("sdkInt", Build.VERSION.SDK_INT);

            boolean hasEac3 = false;
            boolean hasEac3Joc = false;
            boolean hasAc4 = false;
            try {
                android.media.MediaCodecList codecList = new android.media.MediaCodecList(android.media.MediaCodecList.REGULAR_CODECS);
                for (android.media.MediaCodecInfo info : codecList.getCodecInfos()) {
                    if (info.isEncoder()) continue;
                    for (String type : info.getSupportedTypes()) {
                        if (type.equalsIgnoreCase("audio/eac3")) hasEac3 = true;
                        if (type.equalsIgnoreCase("audio/eac3-joc")) hasEac3Joc = true;
                        if (type.equalsIgnoreCase("audio/ac4")) hasAc4 = true;
                    }
                }
            } catch (Exception ignored) {}

            deviceCaps.put("hasDolbyDecoder", hasEac3 || hasEac3Joc || hasAc4);
            deviceCaps.put("hasEac3Decoder", hasEac3);
            deviceCaps.put("hasEac3JocDecoder", hasEac3Joc);
            deviceCaps.put("hasAc4Decoder", hasAc4);

            boolean isSpatialAvailable = false;
            boolean isSpatialEnabled = false;
            int immersiveLevel = 0;
            boolean headTracking = false;

            if (Build.VERSION.SDK_INT >= 32) {
                try {
                    Context ctx = getContext();
                    if (ctx != null) {
                        android.media.AudioManager am = (android.media.AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
                        if (am != null) {
                            android.media.Spatializer spatializer = am.getSpatializer();
                            isSpatialAvailable = spatializer.isAvailable();
                            isSpatialEnabled = spatializer.isEnabled();
                            immersiveLevel = spatializer.getImmersiveAudioLevel();
                            if (Build.VERSION.SDK_INT >= 33) {
                                headTracking = spatializer.isHeadTrackerAvailable();
                            }
                        }
                    }
                } catch (Exception ignored) {}
            }

            deviceCaps.put("isSpatializerAvailable", isSpatialAvailable);
            deviceCaps.put("isSpatializerEnabled", isSpatialEnabled);
            deviceCaps.put("immersiveAudioLevel", immersiveLevel);
            deviceCaps.put("isHeadTrackingSupported", headTracking);
            deviceCaps.put("isDolbyAtmosPassthroughSupported", hasEac3Joc || (Build.VERSION.SDK_INT >= 29 && hasEac3));

            ret.put("deviceCapabilities", deviceCaps);

            // 3. Native Equalizer Live State
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                ret.put("equalizer", fx.getCapabilities());
            }

            call.resolve(ret);
        });
    }

    @PluginMethod
    public void release(PluginCall call) {
        mainHandler.post(() -> {
            stopProgressTracking();
            ExoPlayer player = getPlayer();
            if (player != null) {
                player.stop();
                player.clearMediaItems();
            }
            JSObject ret = new JSObject();
            ret.put("released", true);
            call.resolve(ret);
        });
    }

    private void startProgressTracking() {
        if (isProgressTracking) return;
        isProgressTracking = true;

        progressRunnable = new Runnable() {
            @Override
            public void run() {
                if (!isProgressTracking) return;
                emitProgress();
                mainHandler.postDelayed(this, 350);
            }
        };
        mainHandler.post(progressRunnable);
    }

    private void stopProgressTracking() {
        isProgressTracking = false;
        if (progressRunnable != null) {
            mainHandler.removeCallbacks(progressRunnable);
            progressRunnable = null;
        }
    }

    private void emitProgress() {
        ExoPlayer player = getPlayer();
        if (player == null) return;

        long cur = Math.max(0L, player.getCurrentPosition());
        long dur = Math.max(0L, player.getDuration());
        long buf = Math.max(0L, player.getBufferedPosition());

        JSObject data = new JSObject();
        data.put("currentTimeSec", cur / 1000.0);
        data.put("durationSec", dur > 0 ? dur / 1000.0 : 0.0);
        data.put("bufferedSec", buf / 1000.0);
        data.put("bufferedAheadSec", Math.max(0.0, (buf - cur) / 1000.0));
        data.put("isPlaying", player.isPlaying());
        notifyListeners("positionUpdate", data);
    }

    public static void notifyMediaItemTransition(androidx.media3.common.MediaItem mediaItem, int reason) {
        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("reason", reason);
        data.put("mediaId", (mediaItem != null && mediaItem.mediaId != null) ? mediaItem.mediaId : "");
        if (mediaItem != null && mediaItem.mediaMetadata != null) {
            data.put("title", mediaItem.mediaMetadata.title != null ? mediaItem.mediaMetadata.title.toString() : "");
            data.put("artist", mediaItem.mediaMetadata.artist != null ? mediaItem.mediaMetadata.artist.toString() : "");
            data.put("album", mediaItem.mediaMetadata.albumTitle != null ? mediaItem.mediaMetadata.albumTitle.toString() : "");
        }
        activeInstance.notifyListeners("mediaItemTransition", data);
    }

    public static void notifyPlaybackState(int state) {
        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("state", mapStateString(state));
        activeInstance.notifyListeners("playbackStateChanged", data);

        if (state == Player.STATE_ENDED) {
            if (isExplicitlyLoading) {
                Log.d(TAG, "Suppressed false trackEnded event during explicit media load");
                return;
            }
            JSObject endData = new JSObject();
            endData.put("ended", true);
            activeInstance.notifyListeners("trackEnded", endData);
        }
    }

    public static void notifyIsPlaying(boolean isPlaying) {
        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("isPlaying", isPlaying);
        activeInstance.notifyListeners("isPlayingChanged", data);

        if (isPlaying) {
            activeInstance.startProgressTracking();
        } else {
            activeInstance.stopProgressTracking();
        }
    }

    public static void notifyAudioSessionChanged(int audioSessionId) {
        latestAudioSessionId = audioSessionId;
        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("audioSessionId", audioSessionId);
        activeInstance.notifyListeners("audioSessionChanged", data);
    }

    public static void notifyAudioFormatChanged(androidx.media3.common.Format format) {
        latestAudioFormat = format;
        if (activeInstance == null || format == null) return;
        JSObject data = new JSObject();
        data.put("sampleMimeType", format.sampleMimeType != null ? format.sampleMimeType : "audio/mp4a-latm");
        data.put("codecs", format.codecs != null ? format.codecs : "mp4a.40.2");
        data.put("bitrate", format.bitrate > 0 ? format.bitrate / 1000 : -1);
        data.put("channelCount", format.channelCount > 0 ? format.channelCount : 2);
        data.put("sampleRate", format.sampleRate > 0 ? format.sampleRate : 44100);

        boolean isAtmos = "audio/eac3-joc".equalsIgnoreCase(format.sampleMimeType) ||
                (format.channelCount > 2 && format.codecs != null && format.codecs.toLowerCase().contains("joc"));
        data.put("isDolbyAtmos", isAtmos);

        activeInstance.notifyListeners("audioFormatChanged", data);
    }

    public static void notifyError(PlaybackException error) {
        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("errorCode", error.errorCode);
        data.put("errorMessage", error.getMessage() != null ? error.getMessage() : "PlaybackException");
        activeInstance.notifyListeners("playbackError", data);
    }

    public static void notifySessionAction(String action) {
        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("action", action);
        activeInstance.notifyListeners("mediaSessionAction", data);
    }

    private static String mapStateString(int state) {
        switch (state) {
            case Player.STATE_BUFFERING: return "BUFFERING";
            case Player.STATE_READY: return "READY";
            case Player.STATE_ENDED: return "ENDED";
            case Player.STATE_IDLE:
            default: return "IDLE";
        }
    }

    @Override
    protected void handleOnDestroy() {
        stopProgressTracking();
        activeInstance = null;
        super.handleOnDestroy();
    }
}
