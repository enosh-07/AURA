package com.aura.app;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaScannerConnection;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.net.Uri;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Log;
import androidx.activity.result.ActivityResult;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.OutputStream;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * AURA Native Android Backend & System Audio Plugin
 *
 * Exposes:
 * 1. Embedded backend status and loopback database info to React
 * 2. Android AudioManager audio focus listener (incoming calls, GPS, voice assistants)
 * 3. Headset & Bluetooth disconnect protection (ACTION_AUDIO_BECOMING_NOISY)
 * 4. Runtime device permission checks & requests (Storage, Notifications, Battery, Bluetooth)
 */
@CapacitorPlugin(
    name = "AuraBackend",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }),
        @Permission(alias = "mediaAudio", strings = { Manifest.permission.READ_MEDIA_AUDIO }),
        @Permission(alias = "legacyStorage", strings = { Manifest.permission.READ_EXTERNAL_STORAGE }),
        @Permission(alias = "bluetooth", strings = { Manifest.permission.BLUETOOTH_CONNECT })
    }
)
public class AuraBackendPlugin extends Plugin {

    private static final String TAG = "AuraBackendPlugin";
    private static volatile AuraEmbeddedServer server;
    private static final java.lang.Object SERVER_LOCK = new java.lang.Object();

    private AudioManager audioManager;
    private AudioManager.OnAudioFocusChangeListener focusChangeListener;
    private AudioFocusRequest audioFocusRequest;
    private BroadcastReceiver noisyReceiver;
    private boolean hasRegisteredNoisyReceiver = false;

    public static void setServer(AuraEmbeddedServer embeddedServer) {
        synchronized (SERVER_LOCK) {
            server = embeddedServer;
            SERVER_LOCK.notifyAll();
        }
    }

    public static AuraEmbeddedServer getServer() {
        return server;
    }

    public static AuraEmbeddedServer awaitServer(long timeoutMs) {
        if (server != null && server.isRunning()) return server;
        long deadline = System.currentTimeMillis() + timeoutMs;
        synchronized (SERVER_LOCK) {
            while ((server == null || !server.isRunning()) && System.currentTimeMillis() < deadline) {
                long remaining = deadline - System.currentTimeMillis();
                if (remaining <= 0) break;
                try {
                    SERVER_LOCK.wait(remaining);
                } catch (InterruptedException ignored) {
                    break;
                }
            }
            return server;
        }
    }

    @Override
    public void load() {
        super.load();
        Context ctx = getContext();
        if (ctx != null) {
            audioManager = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            setupAudioFocusListener();
            setupNoisyReceiver(ctx);
        }
    }

    private void setupAudioFocusListener() {
        focusChangeListener = focusChange -> {
            JSObject data = new JSObject();
            switch (focusChange) {
                case AudioManager.AUDIOFOCUS_LOSS:
                    Log.i(TAG, "Audio focus lost permanently");
                    data.put("state", "loss");
                    data.put("shouldPause", true);
                    notifyListeners("audioFocusChange", data);
                    break;
                case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
                    Log.i(TAG, "Audio focus lost temporarily (e.g. phone call or alarm)");
                    data.put("state", "loss_transient");
                    data.put("shouldPause", true);
                    notifyListeners("audioFocusChange", data);
                    break;
                case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK:
                    Log.i(TAG, "Audio focus duck requested (e.g. notification chime)");
                    data.put("state", "duck");
                    data.put("shouldDuck", true);
                    notifyListeners("audioFocusChange", data);
                    break;
                case AudioManager.AUDIOFOCUS_GAIN:
                    Log.i(TAG, "Audio focus regained");
                    data.put("state", "gain");
                    data.put("shouldResume", true);
                    notifyListeners("audioFocusChange", data);
                    break;
            }
        };
    }

    private void setupNoisyReceiver(Context ctx) {
        noisyReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                    Log.i(TAG, "Headphones/Bluetooth disconnected (AUDIO_BECOMING_NOISY)");
                    JSObject data = new JSObject();
                    data.put("reason", "headset_unplugged");
                    notifyListeners("audioBecomingNoisy", data);
                }
            }
        };

        try {
            IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
            ctx.registerReceiver(noisyReceiver, filter);
            hasRegisteredNoisyReceiver = true;
        } catch (Exception e) {
            Log.w(TAG, "Could not register AUDIO_BECOMING_NOISY receiver: " + e.getMessage());
        }
    }

    @PluginMethod
    public void requestAudioFocus(PluginCall call) {
        if (audioManager == null) {
            call.reject("AudioManager not available");
            return;
        }

        // Media3 ExoPlayer in AuraPlaybackService already owns system AudioFocus cleanly;
        // requesting a second competing AudioFocusRequest here triggers AUDIOFOCUS_LOSS (-1) in ExoPlayer.
        AuraPlaybackService svc = AuraPlaybackService.getInstance();
        if (svc != null && svc.getPlayer() != null) {
            JSObject res = new JSObject();
            res.put("granted", true);
            call.resolve(res);
            return;
        }

        int result;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AudioAttributes playbackAttributes = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();

            audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(playbackAttributes)
                    .setAcceptsDelayedFocusGain(true)
                    .setOnAudioFocusChangeListener(focusChangeListener)
                    .build();

            result = audioManager.requestAudioFocus(audioFocusRequest);
        } else {
            result = audioManager.requestAudioFocus(
                    focusChangeListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN
            );
        }

        JSObject res = new JSObject();
        res.put("granted", result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
        call.resolve(res);
    }

    @PluginMethod
    public void abandonAudioFocus(PluginCall call) {
        if (audioManager != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            } else if (focusChangeListener != null) {
                audioManager.abandonAudioFocus(focusChangeListener);
            }
        }
        JSObject res = new JSObject();
        res.put("abandoned", true);
        call.resolve(res);
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.trim().isEmpty()) {
            call.reject("URL must be provided");
            return;
        }
        try {
            Uri uri = Uri.parse(url.trim());
            String scheme = uri.getScheme();
            if (scheme == null || (!scheme.equalsIgnoreCase("http") && !scheme.equalsIgnoreCase("https"))) {
                call.reject("Security violation: Only HTTP and HTTPS schemes are permitted");
                return;
            }
            if (uri.getHost() == null || uri.getHost().trim().isEmpty()) {
                call.reject("Security violation: URL must contain a valid host");
                return;
            }
            Intent browserIntent = new Intent(Intent.ACTION_VIEW, uri);
            browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(browserIntent);
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to open URL in browser: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getBackendInfo(PluginCall call) {
        AuraEmbeddedServer server = awaitServer(800);
        JSObject ret = new JSObject();
        if (server != null && server.isRunning()) {
            ret.put("status", "ready");
            ret.put("port", server.getBoundPort());
            ret.put("url", server.getApiBaseUrl());
            ret.put("platform", "android-embedded");
            ret.put("dbPath", getContext().getDatabasePath(AuraDatabaseHelper.DATABASE_NAME).getAbsolutePath());
            ret.put("loopbackToken", server.getLoopbackToken());
            call.resolve(ret);
        } else {
            ret.put("status", "unavailable");
            ret.put("port", 0);
            ret.put("url", "");
            ret.put("platform", "android-embedded");
            ret.put("loopbackToken", "");
            ret.put("error", "Embedded local backend service is not running.");
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void saveToPhoneDownloads(PluginCall call) {
        String filename = call.getString("filename");
        String mimeType = call.getString("mimeType", "audio/mpeg");
        String title = call.getString("title", "AURA Audio");
        String artist = call.getString("artist", "AURA");
        String album = call.getString("album", "AURA Music");
        String base64Data = call.getString("base64Data");
        String sourceFilePath = call.getString("sourceFilePath");

        if (filename == null || filename.trim().isEmpty()) {
            call.reject("Filename is required");
            return;
        }

        new Thread(() -> {
            try {
                Context ctx = getContext();
                if (ctx == null) {
                    call.reject("Context is not available");
                    return;
                }

                String cleanName = filename.replaceAll("[<>:\"/\\\\|?*\\x00-\\x1F]", "_").trim();
                if (cleanName.isEmpty()) cleanName = "AURA_Audio.mp3";

                String savedPath;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = ctx.getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, cleanName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/AURA");
                    values.put(MediaStore.Audio.Media.TITLE, title);
                    values.put(MediaStore.Audio.Media.ARTIST, artist);
                    values.put(MediaStore.Audio.Media.ALBUM, album);
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                    Uri savedUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (savedUri == null) {
                        call.reject("Failed to create MediaStore entry in Downloads");
                        return;
                    }

                    try (OutputStream os = resolver.openOutputStream(savedUri)) {
                        if (os == null) {
                            call.reject("Failed to open output stream");
                            return;
                        }

                        if (sourceFilePath != null && !sourceFilePath.isEmpty()) {
                            File srcFile = new File(sourceFilePath.replace("file://", ""));
                            if (!srcFile.exists()) {
                                call.reject("Source file does not exist: " + sourceFilePath);
                                return;
                            }
                            try (FileInputStream fis = new FileInputStream(srcFile)) {
                                byte[] buffer = new byte[8192];
                                int read;
                                while ((read = fis.read(buffer)) != -1) {
                                    os.write(buffer, 0, read);
                                }
                            }
                        } else if (base64Data != null && !base64Data.isEmpty()) {
                            byte[] rawBytes = android.util.Base64.decode(base64Data, android.util.Base64.DEFAULT);
                            os.write(rawBytes);
                        } else {
                            call.reject("No data provided (sourceFilePath or base64Data required)");
                            return;
                        }
                        os.flush();
                    }

                    values.clear();
                    values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    resolver.update(savedUri, values, null, null);
                    savedPath = savedUri.toString();
                } else {
                    File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    File auraDir = new File(downloadsDir, "AURA");
                    if (!auraDir.exists()) {
                        auraDir.mkdirs();
                    }
                    File destFile = new File(auraDir, cleanName);
                    if (destFile.exists()) {
                        String base = cleanName.contains(".") ? cleanName.substring(0, cleanName.lastIndexOf('.')) : cleanName;
                        String ext = cleanName.contains(".") ? cleanName.substring(cleanName.lastIndexOf('.')) : "";
                        destFile = new File(auraDir, base + "_" + System.currentTimeMillis() + ext);
                    }

                    try (FileOutputStream fos = new FileOutputStream(destFile)) {
                        if (sourceFilePath != null && !sourceFilePath.isEmpty()) {
                            File srcFile = new File(sourceFilePath.replace("file://", ""));
                            try (FileInputStream fis = new FileInputStream(srcFile)) {
                                byte[] buffer = new byte[8192];
                                int read;
                                while ((read = fis.read(buffer)) != -1) {
                                    fos.write(buffer, 0, read);
                                }
                            }
                        } else if (base64Data != null && !base64Data.isEmpty()) {
                            byte[] rawBytes = android.util.Base64.decode(base64Data, android.util.Base64.DEFAULT);
                            fos.write(rawBytes);
                        }
                        fos.flush();
                    }

                    savedPath = destFile.getAbsolutePath();
                    MediaScannerConnection.scanFile(ctx, new String[]{destFile.getAbsolutePath()}, new String[]{mimeType}, null);
                }

                JSObject res = new JSObject();
                res.put("success", true);
                res.put("path", savedPath);
                res.put("filename", cleanName);
                call.resolve(res);
            } catch (Exception e) {
                Log.e(TAG, "saveToPhoneDownloads error: " + e.getMessage(), e);
                call.reject("Failed to save to phone downloads: " + e.getMessage());
            }
        }).start();
    }

    private boolean isNotificationsGranted(Context ctx) {
        if (ctx == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
        }
        return NotificationManagerCompat.from(ctx).areNotificationsEnabled();
    }

    private boolean isAudioStorageGranted(Context ctx) {
        if (ctx == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_MEDIA_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
        }
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_EXTERNAL_STORAGE)
            == PackageManager.PERMISSION_GRANTED;
    }

    private boolean isBluetoothGranted(Context ctx) {
        if (ctx == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ContextCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_CONNECT)
                == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private boolean isBatteryUnrestricted(Context ctx) {
        if (ctx == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            return pm == null || pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        }
        return true;
    }

    private JSObject buildPermissionsStatus(Context ctx) {
        JSObject status = new JSObject();
        status.put("notifications", isNotificationsGranted(ctx));
        status.put("storage", isAudioStorageGranted(ctx));
        status.put("bluetooth", isBluetoothGranted(ctx));
        status.put("batteryUnrestricted", isBatteryUnrestricted(ctx));
        status.put("apiLevel", Build.VERSION.SDK_INT);
        return status;
    }

    @PluginMethod
    public void getAppPermissionsStatus(PluginCall call) {
        Context ctx = getContext();
        call.resolve(buildPermissionsStatus(ctx));
    }

    @PluginMethod
    public void requestAppPermission(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable");
            return;
        }
        String type = call.getString("type", "");
        if ("notifications".equals(type)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !isNotificationsGranted(ctx)) {
                requestPermissionForAlias("notifications", call, "permissionResultCallback");
                return;
            }
            if (!isNotificationsGranted(ctx)) {
                openNotificationSettingsInternal(ctx);
            }
            JSObject res = new JSObject();
            res.put("granted", isNotificationsGranted(ctx));
            res.put("status", buildPermissionsStatus(ctx));
            call.resolve(res);
            return;
        }

        if ("storage".equals(type)) {
            if (!isAudioStorageGranted(ctx)) {
                String alias = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ? "mediaAudio" : "legacyStorage";
                requestPermissionForAlias(alias, call, "permissionResultCallback");
                return;
            }
            JSObject res = new JSObject();
            res.put("granted", true);
            res.put("status", buildPermissionsStatus(ctx));
            call.resolve(res);
            return;
        }

        if ("bluetooth".equals(type)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !isBluetoothGranted(ctx)) {
                requestPermissionForAlias("bluetooth", call, "permissionResultCallback");
                return;
            }
            JSObject res = new JSObject();
            res.put("granted", true);
            res.put("status", buildPermissionsStatus(ctx));
            call.resolve(res);
            return;
        }

        if ("battery".equals(type)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !isBatteryUnrestricted(ctx)) {
                try {
                    Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    intent.setData(Uri.parse("package:" + ctx.getPackageName()));
                    startActivityForResult(call, intent, "batteryActivityResultCallback");
                    return;
                } catch (Exception e) {
                    try {
                        Intent fallbackIntent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                        startActivityForResult(call, fallbackIntent, "batteryActivityResultCallback");
                        return;
                    } catch (Exception ex) {
                        Log.w(TAG, "Unable to launch battery optimization settings: " + ex.getMessage());
                    }
                }
            }
            JSObject res = new JSObject();
            res.put("granted", isBatteryUnrestricted(ctx));
            res.put("status", buildPermissionsStatus(ctx));
            call.resolve(res);
            return;
        }

        call.reject("Unsupported permission type: " + type);
    }

    @PermissionCallback
    private void permissionResultCallback(PluginCall call) {
        Context ctx = getContext();
        String type = call.getString("type", "");
        boolean granted = false;
        if ("notifications".equals(type)) {
            granted = isNotificationsGranted(ctx) || getPermissionState("notifications") == PermissionState.GRANTED;
        } else if ("storage".equals(type)) {
            granted = isAudioStorageGranted(ctx)
                || getPermissionState("mediaAudio") == PermissionState.GRANTED
                || getPermissionState("legacyStorage") == PermissionState.GRANTED;
        } else if ("bluetooth".equals(type)) {
            granted = isBluetoothGranted(ctx) || getPermissionState("bluetooth") == PermissionState.GRANTED;
        }
        JSObject res = new JSObject();
        res.put("granted", granted);
        res.put("status", buildPermissionsStatus(ctx));
        call.resolve(res);
    }

    @ActivityCallback
    private void batteryActivityResultCallback(PluginCall call, ActivityResult result) {
        Context ctx = getContext();
        JSObject res = new JSObject();
        res.put("granted", isBatteryUnrestricted(ctx));
        res.put("status", buildPermissionsStatus(ctx));
        call.resolve(res);
    }

    @PluginMethod
    public void openAppSystemSettings(PluginCall call) {
        try {
            Context ctx = getContext();
            if (ctx == null) {
                call.reject("Context unavailable");
                return;
            }
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            JSObject res = new JSObject();
            res.put("opened", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to open app settings: " + e.getMessage());
        }
    }

    private void openNotificationSettingsInternal(Context ctx) {
        try {
            Intent intent = new Intent();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
            } else {
                intent.setAction(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
        } catch (Exception ignored) {}
    }

    @Override
    protected void handleOnDestroy() {
        if (hasRegisteredNoisyReceiver && noisyReceiver != null && getContext() != null) {
            try {
                getContext().unregisterReceiver(noisyReceiver);
            } catch (Exception ignored) {}
        }
        if (audioManager != null && focusChangeListener != null) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                    audioManager.abandonAudioFocusRequest(audioFocusRequest);
                } else {
                    audioManager.abandonAudioFocus(focusChangeListener);
                }
            } catch (Exception ignored) {}
        }
        super.handleOnDestroy();
    }
}
