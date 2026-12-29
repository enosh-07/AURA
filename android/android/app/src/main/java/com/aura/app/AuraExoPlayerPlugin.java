package com.aura.app;

import android.bluetooth.BluetoothA2dp;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothProfile;
import android.content.Context;
import android.content.Intent;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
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

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.lang.reflect.Method;
import java.util.List;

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
    private volatile boolean isActivityForeground = true;

    private Handler mainHandler;
    private Runnable progressRunnable;
    private boolean isProgressTracking = false;

    private AudioDeviceCallback audioDeviceCallback;
    private BluetoothA2dp bluetoothA2dpProfile;
    private BluetoothProfile.ServiceListener a2dpServiceListener;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
        mainHandler = new Handler(Looper.getMainLooper());
        ensureServiceStarted(false);
        initAudioRoutingAndBluetooth();
        Log.i(TAG, "AuraExoPlayerPlugin loaded with Bluetooth & Audio Route Intelligence");
    }

    private void initAudioRoutingAndBluetooth() {
        Context ctx = getContext();
        if (ctx == null) return;

        AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        if (am != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            audioDeviceCallback = new AudioDeviceCallback() {
                @Override
                public void onAudioDevicesAdded(AudioDeviceInfo[] addedDevices) {
                    emitAudioRouteChanged();
                }

                @Override
                public void onAudioDevicesRemoved(AudioDeviceInfo[] removedDevices) {
                    emitAudioRouteChanged();
                }
            };
            am.registerAudioDeviceCallback(audioDeviceCallback, mainHandler);
        }

        try {
            BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
            if (adapter != null) {
                a2dpServiceListener = new BluetoothProfile.ServiceListener() {
                    @Override
                    public void onServiceConnected(int profile, BluetoothProfile proxy) {
                        if (profile == BluetoothProfile.A2DP) {
                            bluetoothA2dpProfile = (BluetoothA2dp) proxy;
                            emitAudioRouteChanged();
                        }
                    }

                    @Override
                    public void onServiceDisconnected(int profile) {
                        if (profile == BluetoothProfile.A2DP) {
                            bluetoothA2dpProfile = null;
                            emitAudioRouteChanged();
                        }
                    }
                };
                adapter.getProfileProxy(ctx, a2dpServiceListener, BluetoothProfile.A2DP);
            }
        } catch (Exception e) {
            Log.w(TAG, "BluetoothA2dp proxy setup notice: " + e.getMessage());
        }
    }

    private String getEmbeddedServerRoot() {
        try {
            AuraEmbeddedServer srv = AuraBackendPlugin.getServer();
            if (srv != null && srv.isRunning()) {
                return "http://127.0.0.1:" + srv.getBoundPort();
            }
        } catch (Exception ignored) {}
        return "http://127.0.0.1:4000";
    }

    private String normalizePlaybackUrl(String url) {
        if (url == null) return "";
        String trimmed = url.trim();
        if (trimmed.startsWith("/")) {
            return getEmbeddedServerRoot() + trimmed;
        }
        return trimmed;
    }

    private MediaItem buildMediaItem(String url, String mediaId, String title, String artist, String album, String artwork) {
        String finalUrl = normalizePlaybackUrl(url);
        MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
                .setTitle(title != null && !title.isEmpty() ? title : "Unknown Title")
                .setArtist(artist != null && !artist.isEmpty() ? artist : "Unknown Artist")
                .setAlbumTitle(album != null && !album.isEmpty() ? album : "AURA Master");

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
        return mediaItemBuilder.build();
    }

    private void ensureServiceStarted() {
        ensureServiceStarted(false);
    }

    private void ensureServiceStarted(boolean promoteForeground) {
        Context ctx = getContext();
        if (ctx != null) {
            try {
                Intent intent = new Intent(ctx, AuraPlaybackService.class);
                if (promoteForeground) {
                    intent.setAction(AuraPlaybackService.ACTION_START_FOREGROUND);
                    ContextCompat.startForegroundService(ctx, intent);
                } else {
                    ctx.startService(intent);
                }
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
        Double volumeObj = call.getDouble("volume");

        ensureServiceStarted(true);

        mainHandler.post(() -> {
            ExoPlayer player = getPlayer();
            if (player == null) {
                // Retry once if service was just starting
                mainHandler.postDelayed(() -> {
                    ExoPlayer p2 = getPlayer();
                    if (p2 != null) {
                        loadIntoPlayer(p2, mediaId, url, title, artist, album, artwork, positionMs, autoplay, volumeObj, call);
                    } else {
                        call.reject("AuraPlaybackService player could not be initialized");
                    }
                }, 150);
                return;
            }
            loadIntoPlayer(player, mediaId, url, title, artist, album, artwork, positionMs, autoplay, volumeObj, call);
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
            Double volumeObj,
            PluginCall call
    ) {
        try {
            isExplicitlyLoading = true;
            if (url == null || url.trim().isEmpty()) {
                isExplicitlyLoading = false;
                call.reject("Audio URL cannot be empty");
                return;
            }

            MediaItem mediaItem = buildMediaItem(url, mediaId, title, artist, album, artwork);

            AuraPlaybackService service = AuraPlaybackService.getInstance();
            if (service != null) {
                service.startForegroundWithNotification(title, artist);
            }
            if (volumeObj != null && !Double.isNaN(volumeObj)) {
                player.setVolume((float) Math.max(0.0, Math.min(1.0, volumeObj)));
            }
            int currentSessionId = player.getAudioSessionId();
            if (currentSessionId > 0 && service != null && service.getAudioEffectsManager() != null) {
                service.getAudioEffectsManager().attachToSession(currentSessionId);
            }
            player.pause();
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
                MediaItem nextMediaItem = buildMediaItem(url, mediaId, title, artist, album, artwork);

                // Robust playlist management for lookahead:
                int currentIndex = player.getCurrentMediaItemIndex();
                // 1. Remove played items that precede the currently active item
                if (currentIndex > 0) {
                    player.removeMediaItems(0, currentIndex);
                    currentIndex = 0;
                }
                // 2. Remove any existing lookahead items positioned after the currently playing item
                int totalCount = player.getMediaItemCount();
                if (totalCount > 1) {
                    player.removeMediaItems(1, totalCount);
                }
                // 3. Append the new lookahead item at index 1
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
    public void setPlaylistQueue(PluginCall call) {
        com.getcapacitor.JSArray tracksArray = call.getArray("tracks");
        if (tracksArray == null) {
            call.reject("tracks array is required");
            return;
        }
        String currentMediaId = call.getString("currentMediaId", "");
        String repeatModeStr = call.getString("repeatMode", null);

        mainHandler.post(() -> {
            ExoPlayer player = getPlayer();
            if (player == null) {
                call.reject("Player not initialized");
                return;
            }
            try {
                if (repeatModeStr != null) {
                    int rm = Player.REPEAT_MODE_OFF;
                    if ("one".equalsIgnoreCase(repeatModeStr)) rm = Player.REPEAT_MODE_ONE;
                    else if ("all".equalsIgnoreCase(repeatModeStr)) rm = Player.REPEAT_MODE_ALL;
                    player.setRepeatMode(rm);
                }

                java.util.List<MediaItem> allItems = new java.util.ArrayList<>();
                int activeIdxInNew = -1;
                for (int i = 0; i < tracksArray.length(); i++) {
                    org.json.JSONObject obj = tracksArray.optJSONObject(i);
                    if (obj == null) continue;
                    String tUrl = obj.optString("url", "");
                    if (tUrl.isEmpty()) continue;
                    String tId = obj.optString("mediaId", tUrl);
                    String tTitle = obj.optString("title", "Unknown Title");
                    String tArtist = obj.optString("artist", "Unknown Artist");
                    String tAlbum = obj.optString("album", "AURA Master");
                    String tArt = obj.optString("artwork", "");
                    MediaItem item = buildMediaItem(tUrl, tId, tTitle, tArtist, tAlbum, tArt);
                    if (activeIdxInNew == -1 && !currentMediaId.isEmpty() && currentMediaId.equals(tId)) {
                        activeIdxInNew = allItems.size();
                    }
                    allItems.add(item);
                }

                if (allItems.isEmpty()) {
                    JSObject ret = new JSObject();
                    ret.put("synced", false);
                    ret.put("count", 0);
                    call.resolve(ret);
                    return;
                }

                MediaItem playingItem = player.getCurrentMediaItem();
                String playingId = playingItem != null ? playingItem.mediaId : "";

                // Fast-path no-op if ExoPlayer already holds the identical ordered mediaIds
                if (player.getMediaItemCount() == allItems.size()) {
                    boolean matches = true;
                    for (int i = 0; i < allItems.size(); i++) {
                        String existingId = player.getMediaItemAt(i).mediaId;
                        String nextId = allItems.get(i).mediaId;
                        if (!existingId.equals(nextId)) {
                            matches = false;
                            break;
                        }
                    }
                    if (matches) {
                        JSObject ret = new JSObject();
                        ret.put("synced", true);
                        ret.put("unchanged", true);
                        ret.put("count", player.getMediaItemCount());
                        ret.put("currentIndex", player.getCurrentMediaItemIndex());
                        call.resolve(ret);
                        return;
                    }
                }

                if (activeIdxInNew != -1 && playingItem != null && currentMediaId.equals(playingId)) {
                    // Seamlessly splice before/after tracks around the actively playing track with ZERO audio interruption!
                    int curIdx = player.getCurrentMediaItemIndex();
                    if (curIdx > 0) {
                        player.removeMediaItems(0, curIdx);
                    }
                    int remaining = player.getMediaItemCount();
                    if (remaining > 1) {
                        player.removeMediaItems(1, remaining);
                    }
                    if (activeIdxInNew > 0) {
                        player.addMediaItems(0, allItems.subList(0, activeIdxInNew));
                    }
                    if (activeIdxInNew + 1 < allItems.size()) {
                        player.addMediaItems(allItems.subList(activeIdxInNew + 1, allItems.size()));
                    }
                } else if (activeIdxInNew == -1 && playingItem != null) {
                    // Active track not in list: keep current item at 0 and append all queued items after it
                    int curIdx = player.getCurrentMediaItemIndex();
                    if (curIdx > 0) {
                        player.removeMediaItems(0, curIdx);
                    }
                    int remaining = player.getMediaItemCount();
                    if (remaining > 1) {
                        player.removeMediaItems(1, remaining);
                    }
                    player.addMediaItems(allItems);
                } else if (playingItem == null && activeIdxInNew != -1) {
                    player.setMediaItems(allItems, activeIdxInNew, 0L);
                    player.prepare();
                } else {
                    JSObject ret = new JSObject();
                    ret.put("synced", false);
                    ret.put("reason", "pending_load");
                    ret.put("count", player.getMediaItemCount());
                    call.resolve(ret);
                    return;
                }

                Log.i(TAG, "Native ExoPlayer queue synced: total=" + player.getMediaItemCount() + ", currentIndex=" + player.getCurrentMediaItemIndex());
                JSObject ret = new JSObject();
                ret.put("synced", true);
                ret.put("count", player.getMediaItemCount());
                ret.put("currentIndex", player.getCurrentMediaItemIndex());
                call.resolve(ret);
            } catch (Exception e) {
                Log.w(TAG, "Failed to sync playlist queue to ExoPlayer: " + e.getMessage());
                call.reject("Failed to sync playlist queue: " + e.getMessage());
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
            if (player == null) {
                JSObject ret = new JSObject();
                ret.put("playing", false);
                ret.put("needsReload", true);
                ret.put("playbackState", "IDLE");
                ret.put("mediaItemCount", 0);
                call.resolve(ret);
                return;
            }

            int count = player.getMediaItemCount();
            int state = player.getPlaybackState();
            boolean hasError = player.getPlayerError() != null;
            MediaItem curItem = player.getCurrentMediaItem();
            String curId = curItem != null && curItem.mediaId != null ? curItem.mediaId : "";

            if (count <= 0 || hasError) {
                JSObject ret = new JSObject();
                ret.put("playing", false);
                ret.put("needsReload", true);
                ret.put("playbackState", mapStateString(state));
                ret.put("mediaItemCount", count);
                ret.put("currentMediaId", curId);
                if (hasError && player.getPlayerError() != null) {
                    ret.put("error", player.getPlayerError().getMessage());
                }
                call.resolve(ret);
                return;
            }

            if (state == Player.STATE_ENDED) {
                player.seekTo(0);
            }
            if (state == Player.STATE_IDLE) {
                player.prepare();
            }
            player.play();
            startProgressTracking();
            AuraPlaybackService service = AuraPlaybackService.getInstance();
            if (service != null) {
                service.updateForegroundNotification(true);
            }
            JSObject ret = new JSObject();
            ret.put("playing", true);
            ret.put("needsReload", false);
            ret.put("playbackState", mapStateString(player.getPlaybackState()));
            ret.put("mediaItemCount", count);
            ret.put("currentMediaId", curId);
            call.resolve(ret);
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
                MediaItem curItem = player.getCurrentMediaItem();
                ret.put("currentMediaId", curItem != null && curItem.mediaId != null ? curItem.mediaId : "");
                if (curItem != null && curItem.mediaMetadata != null) {
                    if (curItem.mediaMetadata.title != null) ret.put("title", curItem.mediaMetadata.title.toString());
                    if (curItem.mediaMetadata.artist != null) ret.put("artist", curItem.mediaMetadata.artist.toString());
                    if (curItem.mediaMetadata.albumTitle != null) ret.put("album", curItem.mediaMetadata.albumTitle.toString());
                    if (curItem.mediaMetadata.artworkUri != null) ret.put("artwork", curItem.mediaMetadata.artworkUri.toString());
                }
                ret.put("currentIndex", player.getCurrentMediaItemIndex());
                ret.put("mediaItemCount", player.getMediaItemCount());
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
            if (getContext() != null) {
                fx.setContext(getContext());
            }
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
    public void applyAudioEffects(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", true);
        String preset = call.getString("preset", "Original");
        String intensity = call.getString("intensity", "balanced");
        Double bassStrength = call.getDouble("bassBoostStrength", 0.0);
        Double virtStrength = call.getDouble("virtualizerStrength", 0.0);
        Double preampDb = call.getDouble("preampGainDb", 0.0);
        String qualityTier = call.getString("qualityTier", "HIGH");
        Boolean bitPerfect = call.getBoolean("bitPerfect", false);
        Boolean loudnessNormalization = call.getBoolean("loudnessNormalization", null);
        com.getcapacitor.JSArray bandsArray = call.getArray("bands");
        float[] gains = new float[5];
        if (bandsArray != null) {
            for (int i = 0; i < Math.min(5, bandsArray.length()); i++) {
                try {
                    gains[i] = (float) bandsArray.getDouble(i);
                } catch (Exception e) {
                    gains[i] = 0.0f;
                }
            }
        }
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                if (loudnessNormalization != null) {
                    fx.setLoudnessNormalization(loudnessNormalization);
                }
                fx.applyAudioEffects(
                        enabled != null && enabled,
                        preset,
                        intensity,
                        gains,
                        bassStrength != null ? bassStrength.floatValue() : 0.0f,
                        virtStrength != null ? virtStrength.floatValue() : 0.0f,
                        preampDb != null ? preampDb.floatValue() : 0.0f,
                        qualityTier,
                        bitPerfect != null && bitPerfect
                );
                JSObject ret = fx.getCapabilities();
                ret.put("applied", true);
                call.resolve(ret);
            } else {
                call.reject("Audio effects manager unavailable");
            }
        });
    }

    @PluginMethod
    public void setLoudnessNormalization(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", false);
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                fx.setLoudnessNormalization(enabled != null && enabled);
                JSObject ret = new JSObject();
                ret.put("enabled", enabled != null && enabled);
                call.resolve(ret);
            } else {
                call.reject("Audio effects manager unavailable");
            }
        });
    }

    @PluginMethod
    public void setQualityTier(PluginCall call) {
        String qualityTier = call.getString("qualityTier", "HIGH");
        Boolean bitPerfect = call.getBoolean("bitPerfect", false);
        Log.i(TAG, "Quality Tier requested: " + qualityTier + " (bitPerfect=" + (bitPerfect != null && bitPerfect) + ")");
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                fx.setQualityTier(qualityTier, bitPerfect != null && bitPerfect);
                JSObject ret = new JSObject();
                ret.put("qualityTier", qualityTier);
                ret.put("bitPerfect", bitPerfect != null && bitPerfect);
                call.resolve(ret);
            } else {
                call.reject("Audio effects manager unavailable");
            }
        });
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
        String intensity = call.getString("intensity", "balanced");
        if (preset == null) {
            call.reject("preset name is required");
            return;
        }
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                fx.setIntensity(intensity);
                fx.setPreset(preset);
                JSObject ret = new JSObject();
                ret.put("preset", preset);
                ret.put("intensity", intensity);
                call.resolve(ret);
            } else {
                call.reject("Audio effects manager unavailable");
            }
        });
    }

    @PluginMethod
    public void setEqualizerIntensity(PluginCall call) {
        String intensity = call.getString("intensity", "balanced");
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                fx.setIntensity(intensity);
                JSObject ret = new JSObject();
                ret.put("intensity", intensity);
                call.resolve(ret);
            } else {
                call.reject("Audio effects manager unavailable");
            }
        });
    }

    @PluginMethod
    public void confirmAudioEffectsApplied(PluginCall call) {
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                JSObject caps = fx.getCapabilities();
                caps.put("applied", true);
                call.resolve(caps);
            } else {
                JSObject ret = new JSObject();
                ret.put("applied", false);
                ret.put("error", "Audio effects manager unavailable");
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void isSpatialAudioSupported(PluginCall call) {
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                call.resolve(fx.getSpatializerStatus());
            } else {
                JSObject ret = new JSObject();
                ret.put("supported", false);
                ret.put("available", false);
                ret.put("enabled", false);
                ret.put("binauralVirtualizationActive", false);
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void setSpatialAudioEnabled(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", true);
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                if (enabled) {
                    fx.setVirtualizer(0.75f);
                } else {
                    fx.setVirtualizer(0.0f);
                }
                JSObject ret = new JSObject();
                ret.put("spatialAudioEnabled", enabled);
                ret.put("virtualizationStrength", enabled ? 0.75 : 0.0);
                call.resolve(ret);
            } else {
                call.reject("Audio effects manager unavailable");
            }
        });
    }

    @PluginMethod
    public void setSpatialAudioIntensity(PluginCall call) {
        Double intensity = call.getDouble("intensity", 0.5);
        mainHandler.post(() -> {
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                fx.setVirtualizer(intensity.floatValue());
                JSObject ret = new JSObject();
                ret.put("intensity", intensity);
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
            boolean canSpatializeMusic = false;
            int spatializationMode = 0;
            int spatializationLevel = 0;
            JSArray supportedMasks = new JSArray();

            try {
                Context ctx = getContext();
                if (ctx != null) {
                    SpatialAudioHelper spatialHelper = new SpatialAudioHelper(ctx);
                    isSpatialAvailable = spatialHelper.isSpatializerAvailable();
                    isSpatialEnabled = spatialHelper.isSpatializerEnabled();
                    Integer lvl = spatialHelper.getImmersiveLevel();
                    immersiveLevel = lvl != null ? lvl : 0;
                    headTracking = spatialHelper.isHeadTrackingAvailable();
                    canSpatializeMusic = spatialHelper.canMusicBeSpatialized();
                    Integer mode = spatialHelper.getSpatializationMode();
                    spatializationMode = mode != null ? mode : 0;
                    Integer spLevel = spatialHelper.getSpatializationLevel();
                    spatializationLevel = spLevel != null ? spLevel : 0;
                    int[] masks = spatialHelper.getSupportedChannelMasks();
                    if (masks != null) {
                        for (int m : masks) {
                            supportedMasks.put(m);
                        }
                    }
                }
            } catch (Exception ignored) {}

            deviceCaps.put("isSpatializerAvailable", isSpatialAvailable);
            deviceCaps.put("isSpatializerEnabled", isSpatialEnabled);
            deviceCaps.put("immersiveAudioLevel", immersiveLevel);
            deviceCaps.put("isHeadTrackingSupported", headTracking);
            deviceCaps.put("canSpatializeMusic", canSpatializeMusic);
            deviceCaps.put("spatializationMode", spatializationMode);
            deviceCaps.put("spatializationLevel", spatializationLevel);
            deviceCaps.put("supportedChannelMasks", supportedMasks);
            deviceCaps.put("isDolbyAtmosPassthroughSupported", hasEac3Joc || (Build.VERSION.SDK_INT >= 29 && hasEac3));

            ret.put("deviceCapabilities", deviceCaps);

            // 3. Native Equalizer Live State
            AuraAudioEffectsManager fx = getAudioEffectsManager();
            if (fx != null) {
                ret.put("equalizer", fx.getCapabilities());
            }

            // 4. Live Audio Output Route & Bluetooth Codec Telemetry
            ret.put("audioRoute", getAudioRouteInfo());

            call.resolve(ret);
        });
    }

    @PluginMethod
    public void getAudioRoute(PluginCall call) {
        mainHandler.post(() -> {
            call.resolve(getAudioRouteInfo());
        });
    }

    public JSObject getAudioRouteInfo() {
        JSObject route = new JSObject();
        Context ctx = getContext();
        if (ctx == null) {
            route.put("routeType", "UNKNOWN");
            route.put("deviceName", "Unknown Audio Output");
            route.put("isBluetooth", false);
            route.put("bluetoothCodec", "NOT_APPLICABLE");
            route.put("bluetoothCodecStatus", "NOT_APPLICABLE");
            return route;
        }

        AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        if (am == null) {
            route.put("routeType", "UNKNOWN");
            route.put("deviceName", "Unknown Audio Output");
            route.put("isBluetooth", false);
            route.put("bluetoothCodec", "NOT_APPLICABLE");
            route.put("bluetoothCodecStatus", "NOT_APPLICABLE");
            return route;
        }

        boolean foundBluetooth = false;
        boolean foundWired = false;
        boolean foundUsb = false;
        String bluetoothDeviceName = null;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            AudioDeviceInfo[] devices = am.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
            for (AudioDeviceInfo dev : devices) {
                int type = dev.getType();
                if (type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
                    type == 26 /* TYPE_BLE_HEADSET */ ||
                    type == 27 /* TYPE_BLE_SPEAKER */ ||
                    type == 30 /* TYPE_BLE_BROADCAST */) {
                    foundBluetooth = true;
                    CharSequence pName = dev.getProductName();
                    if (pName != null && pName.length() > 0) {
                        bluetoothDeviceName = pName.toString();
                    }
                    break;
                } else if (type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                           type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES) {
                    foundWired = true;
                } else if (type == AudioDeviceInfo.TYPE_USB_HEADSET ||
                           type == AudioDeviceInfo.TYPE_USB_DEVICE) {
                    foundUsb = true;
                }
            }
        }

        if (foundBluetooth) {
            route.put("routeType", "BLUETOOTH_A2DP");
            route.put("deviceName", bluetoothDeviceName != null ? bluetoothDeviceName : "Bluetooth Wireless Earbuds");
            route.put("isBluetooth", true);
            extractBluetoothCodecInfo(route);
        } else if (foundUsb) {
            route.put("routeType", "USB_DAC");
            route.put("deviceName", "USB Direct Audio DAC");
            route.put("isBluetooth", false);
            route.put("bluetoothCodec", "NOT_APPLICABLE");
            route.put("bluetoothCodecStatus", "NOT_APPLICABLE");
        } else if (foundWired) {
            route.put("routeType", "WIRED_HEADPHONES");
            route.put("deviceName", "Wired 3.5mm Headset / Headphones");
            route.put("isBluetooth", false);
            route.put("bluetoothCodec", "NOT_APPLICABLE");
            route.put("bluetoothCodecStatus", "NOT_APPLICABLE");
        } else {
            route.put("routeType", "BUILTIN_SPEAKER");
            route.put("deviceName", Build.MANUFACTURER + " " + Build.MODEL + " Internal Speaker");
            route.put("isBluetooth", false);
            route.put("bluetoothCodec", "NOT_APPLICABLE");
            route.put("bluetoothCodecStatus", "NOT_APPLICABLE");
        }

        return route;
    }

    private void extractBluetoothCodecInfo(JSObject route) {
        if (bluetoothA2dpProfile == null) {
            route.put("bluetoothCodec", "UNAVAILABLE");
            route.put("bluetoothCodecStatus", "UNAVAILABLE");
            return;
        }

        try {
            BluetoothDevice activeDev = null;
            try {
                Method getActiveDevMethod = bluetoothA2dpProfile.getClass().getMethod("getActiveDevice");
                activeDev = (BluetoothDevice) getActiveDevMethod.invoke(bluetoothA2dpProfile);
            } catch (Exception ignored) {
                try {
                    List<BluetoothDevice> connected = bluetoothA2dpProfile.getConnectedDevices();
                    if (connected != null && !connected.isEmpty()) {
                        activeDev = connected.get(0);
                    }
                } catch (Exception ignored2) {}
            }

            if (activeDev == null) {
                route.put("bluetoothCodec", "UNAVAILABLE");
                route.put("bluetoothCodecStatus", "UNAVAILABLE");
                return;
            }

            Method getCodecStatusMethod = bluetoothA2dpProfile.getClass().getMethod("getCodecStatus", BluetoothDevice.class);
            Object codecStatus = getCodecStatusMethod.invoke(bluetoothA2dpProfile, activeDev);
            if (codecStatus == null) {
                route.put("bluetoothCodec", "UNAVAILABLE");
                route.put("bluetoothCodecStatus", "UNAVAILABLE");
                return;
            }

            Method getCodecConfigMethod = codecStatus.getClass().getMethod("getCodecConfig");
            Object codecConfig = getCodecConfigMethod.invoke(codecStatus);
            if (codecConfig == null) {
                route.put("bluetoothCodec", "UNAVAILABLE");
                route.put("bluetoothCodecStatus", "UNAVAILABLE");
                return;
            }

            Method getCodecTypeMethod = codecConfig.getClass().getMethod("getCodecType");
            int codecType = (Integer) getCodecTypeMethod.invoke(codecConfig);

            String codecName;
            switch (codecType) {
                case 0: codecName = "SBC"; break;
                case 1: codecName = "AAC"; break;
                case 2: codecName = "aptX"; break;
                case 3: codecName = "aptX HD"; break;
                case 4: codecName = "LDAC"; break;
                case 5:
                case 6: codecName = "LC3"; break;
                default: codecName = "Bluetooth (" + codecType + ")"; break;
            }

            int sampleRateHz = 44100;
            try {
                Method getSampleRateMethod = codecConfig.getClass().getMethod("getSampleRate");
                int srMask = (Integer) getSampleRateMethod.invoke(codecConfig);
                if ((srMask & (1 << 0)) != 0) sampleRateHz = 44100;
                else if ((srMask & (1 << 1)) != 0) sampleRateHz = 48000;
                else if ((srMask & (1 << 2)) != 0) sampleRateHz = 88200;
                else if ((srMask & (1 << 3)) != 0) sampleRateHz = 96000;
                else if ((srMask & (1 << 4)) != 0) sampleRateHz = 176400;
                else if ((srMask & (1 << 5)) != 0) sampleRateHz = 192000;
            } catch (Exception ignored) {}

            int bitsPerSample = 16;
            try {
                Method getBitsMethod = codecConfig.getClass().getMethod("getBitsPerSample");
                int bitsMask = (Integer) getBitsMethod.invoke(codecConfig);
                if ((bitsMask & (1 << 1)) != 0) bitsPerSample = 24;
                else if ((bitsMask & (1 << 2)) != 0) bitsPerSample = 32;
                else bitsPerSample = 16;
            } catch (Exception ignored) {}

            route.put("bluetoothCodec", codecName);
            route.put("bluetoothCodecStatus", "VERIFIED");
            route.put("bluetoothSampleRate", sampleRateHz);
            route.put("bluetoothBitsPerSample", bitsPerSample);

        } catch (Exception e) {
            Log.d(TAG, "Bluetooth codec query fallback: " + e.getMessage());
            route.put("bluetoothCodec", "UNAVAILABLE");
            route.put("bluetoothCodecStatus", "UNAVAILABLE");
        }
    }

    private static void safeNotifyListeners(String eventName, JSObject data) {
        AuraExoPlayerPlugin inst = activeInstance;
        if (inst == null || inst.getBridge() == null) return;
        try {
            inst.notifyListeners(eventName, data);
        } catch (Exception e) {
            Log.d(TAG, "Ignored notifyListeners(" + eventName + ") while detached: " + e.getMessage());
        }
    }

    private void emitAudioRouteChanged() {
        final AuraExoPlayerPlugin target = this;
        if (mainHandler == null) return;
        mainHandler.post(() -> {
            if (activeInstance != target || target.getBridge() == null) return;
            try {
                JSObject routeInfo = target.getAudioRouteInfo();
                target.notifyListeners("audioRouteChanged", routeInfo);
            } catch (Exception ignored) {}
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
        if (isProgressTracking || !isActivityForeground) return;
        isProgressTracking = true;

        progressRunnable = new Runnable() {
            @Override
            public void run() {
                if (!isProgressTracking || !isActivityForeground) {
                    isProgressTracking = false;
                    return;
                }
                emitProgress();
                mainHandler.postDelayed(this, 350);
            }
        };
        mainHandler.post(progressRunnable);
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        isActivityForeground = false;
        stopProgressTracking();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        isActivityForeground = true;
        if (mainHandler != null) {
            mainHandler.post(() -> {
                ExoPlayer player = getPlayer();
                if (player != null) {
                    emitProgress();
                    if (player.isPlaying()) {
                        startProgressTracking();
                    }
                }
            });
        }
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
        if (getBridge() != null) {
            try {
                notifyListeners("positionUpdate", data);
            } catch (Exception ignored) {}
        }
    }

    public static void notifyMediaItemTransition(androidx.media3.common.MediaItem mediaItem, int reason) {
        AuraExoPlayerPlugin inst = activeInstance;
        if (inst == null) return;
        JSObject data = new JSObject();
        data.put("reason", reason);
        data.put("mediaId", (mediaItem != null && mediaItem.mediaId != null) ? mediaItem.mediaId : "");
        if (mediaItem != null && mediaItem.mediaMetadata != null) {
            data.put("title", mediaItem.mediaMetadata.title != null ? mediaItem.mediaMetadata.title.toString() : "");
            data.put("artist", mediaItem.mediaMetadata.artist != null ? mediaItem.mediaMetadata.artist.toString() : "");
            data.put("album", mediaItem.mediaMetadata.albumTitle != null ? mediaItem.mediaMetadata.albumTitle.toString() : "");
        }
        safeNotifyListeners("mediaItemTransition", data);
    }

    public static void notifyPlaybackState(int state) {
        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("state", mapStateString(state));
        safeNotifyListeners("playbackStateChanged", data);

        if (state == Player.STATE_ENDED) {
            if (isExplicitlyLoading) {
                Log.d(TAG, "Suppressed false trackEnded event during explicit media load");
                return;
            }
            JSObject endData = new JSObject();
            endData.put("ended", true);
            safeNotifyListeners("trackEnded", endData);
        }
    }

    public static void notifyIsPlaying(boolean isPlaying) {
        AuraExoPlayerPlugin inst = activeInstance;
        if (inst == null) return;
        JSObject data = new JSObject();
        data.put("isPlaying", isPlaying);
        safeNotifyListeners("isPlayingChanged", data);

        if (isPlaying) {
            inst.startProgressTracking();
        } else {
            inst.stopProgressTracking();
        }
    }

    public static void notifyAudioSessionChanged(int audioSessionId) {
        latestAudioSessionId = audioSessionId;
        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("audioSessionId", audioSessionId);
        safeNotifyListeners("audioSessionChanged", data);
    }

    public static void notifyAudioFormatChanged(androidx.media3.common.Format format) {
        latestAudioFormat = format;
        if (format == null) return;
        String mime = format.sampleMimeType != null ? format.sampleMimeType : "audio/mp4a-latm";
        String codecStr = format.codecs != null ? format.codecs : "mp4a.40.2";
        int kbps = format.bitrate > 0 ? format.bitrate / 1000 : -1;
        int ch = format.channelCount > 0 ? format.channelCount : 2;
        int hz = format.sampleRate > 0 ? format.sampleRate : 44100;
        Log.i(TAG, "Stream Format: " + (kbps > 0 ? kbps + " kbps" : "unknown kbps")
                + " | mime=" + mime + " | codec=" + codecStr
                + " | sampleRate=" + hz + " Hz | channels=" + ch);

        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("sampleMimeType", mime);
        data.put("codecs", codecStr);
        data.put("bitrate", kbps);
        data.put("channelCount", ch);
        data.put("sampleRate", hz);

        boolean isAtmos = "audio/eac3-joc".equalsIgnoreCase(format.sampleMimeType) ||
                (format.channelCount > 2 && format.codecs != null && format.codecs.toLowerCase().contains("joc"));
        data.put("isDolbyAtmos", isAtmos);

        safeNotifyListeners("audioFormatChanged", data);
    }

    public static void notifyError(PlaybackException error) {
        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("errorCode", error.errorCode);
        data.put("errorMessage", error.getMessage() != null ? error.getMessage() : "PlaybackException");
        safeNotifyListeners("playbackError", data);
    }

    public static void notifySessionAction(String action) {
        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("action", action);
        safeNotifyListeners("mediaSessionAction", data);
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
        Context ctx = getContext();
        if (ctx != null) {
            AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            if (am != null && audioDeviceCallback != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    am.unregisterAudioDeviceCallback(audioDeviceCallback);
                } catch (Exception ignored) {}
            }
            if (bluetoothA2dpProfile != null) {
                try {
                    BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
                    if (adapter != null) {
                        adapter.closeProfileProxy(BluetoothProfile.A2DP, bluetoothA2dpProfile);
                    }
                } catch (Exception ignored) {}
            }
        }
        activeInstance = null;
        super.handleOnDestroy();
    }
}
