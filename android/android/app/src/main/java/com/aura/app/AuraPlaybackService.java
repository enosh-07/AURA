package com.aura.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;
import android.view.KeyEvent;

import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.ForwardingPlayer;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import androidx.media3.session.MediaStyleNotificationHelper;
import androidx.media3.session.SessionResult;
import com.aura.app.widget.AuraWidgetProvider;

/**
 * AuraPlaybackService
 *
 * AndroidX Media3 MediaSessionService managing background playback,
 * system media notifications, lock-screen controls, Bluetooth AVRCP hardware buttons,
 * wake locks, and audio focus.
 */
public class AuraPlaybackService extends MediaSessionService {

    private static final String TAG = "AuraPlaybackService";
    public static final String CHANNEL_ID = "aura_playback_channel";
    public static final int NOTIFICATION_ID = 1001;
    public static final String ACTION_START_FOREGROUND = "com.aura.app.ACTION_START_FOREGROUND";
    public static final String ACTION_PLAY_PAUSE = "com.aura.app.ACTION_PLAY_PAUSE";
    public static final String ACTION_NEXT = "com.aura.app.ACTION_NEXT";
    public static final String ACTION_PREV = "com.aura.app.ACTION_PREV";

    private static AuraPlaybackService instance;
    private ExoPlayer player;
    private ForwardingPlayer sessionPlayer;
    private MediaSession mediaSession;
    private AuraAudioEffectsManager audioEffectsManager;
    private Handler mainHandler;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;

    public static AuraPlaybackService getInstance() {
        return instance;
    }

    public ExoPlayer getPlayer() {
        return player;
    }

    public MediaSession getMediaSession() {
        return mediaSession;
    }

    public AuraAudioEffectsManager getAudioEffectsManager() {
        return audioEffectsManager;
    }

    private String currentTitle = "AURA Music";
    private String currentArtist = "Playing";

    public void startForegroundWithNotification(String title, String artist) {
        if (title != null && !title.trim().isEmpty()) {
            this.currentTitle = title.trim();
        }
        if (artist != null && !artist.trim().isEmpty()) {
            this.currentArtist = artist.trim();
        }
        boolean isPlaying = player != null && (player.isPlaying() || player.getPlayWhenReady());
        updateForegroundNotification(isPlaying);
    }

    private void acquirePlaybackLocks() {
        try {
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(4 * 60 * 60 * 1000L);
            }
        } catch (Exception e) {
            Log.w(TAG, "WakeLock acquire notice: " + e.getMessage());
        }
        try {
            if (wifiLock != null && !wifiLock.isHeld()) {
                wifiLock.acquire();
            }
        } catch (Exception e) {
            Log.w(TAG, "WifiLock acquire notice: " + e.getMessage());
        }
    }

    private void releasePlaybackLocks() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {}
        try {
            if (wifiLock != null && wifiLock.isHeld()) {
                wifiLock.release();
            }
        } catch (Exception ignored) {}
    }

    public void handleSkipNext() {
        if (player == null) {
            AuraExoPlayerPlugin.notifySessionAction("next");
            return;
        }
        acquirePlaybackLocks();
        int count = player.getMediaItemCount();
        int curIdx = player.getCurrentMediaItemIndex();
        if (count <= 1) {
            AuraExoPlayerPlugin.notifySessionAction("next");
            return;
        }
        if (curIdx + 1 < count) {
            player.seekTo(curIdx + 1, 0);
            player.prepare();
            player.play();
        } else if (player.getRepeatMode() == Player.REPEAT_MODE_ALL) {
            player.seekTo(0, 0);
            player.prepare();
            player.play();
        } else {
            AuraExoPlayerPlugin.notifySessionAction("next");
        }
    }

    public void handleSkipPrevious() {
        if (player == null) {
            AuraExoPlayerPlugin.notifySessionAction("prev");
            return;
        }
        acquirePlaybackLocks();
        if (player.getCurrentPosition() > 3500) {
            player.seekTo(0);
            player.play();
            return;
        }
        int count = player.getMediaItemCount();
        int curIdx = player.getCurrentMediaItemIndex();
        if (player.hasPreviousMediaItem()) {
            player.seekToPreviousMediaItem();
            player.prepare();
            player.play();
        } else if (curIdx > 0 && count > 0) {
            player.seekTo(curIdx - 1, 0);
            player.prepare();
            player.play();
        } else if (player.getRepeatMode() == Player.REPEAT_MODE_ALL && count > 0) {
            player.seekTo(count - 1, 0);
            player.prepare();
            player.play();
        } else {
            AuraExoPlayerPlugin.notifySessionAction("prev");
        }
    }

    public void handleTogglePlayPause() {
        if (player == null) {
            AuraExoPlayerPlugin.notifySessionAction("play");
            return;
        }
        if (player.isPlaying()) {
            player.pause();
        } else {
            acquirePlaybackLocks();
            if (player.getPlaybackState() == Player.STATE_ENDED) {
                player.seekTo(0);
            }
            if (player.getPlaybackState() == Player.STATE_IDLE) {
                player.prepare();
            }
            player.play();
        }
        updateForegroundNotification(player.isPlaying());
    }

    @OptIn(markerClass = UnstableApi.class)
    public void updateForegroundNotification(boolean isPlaying) {
        try {
            Intent intent = new Intent(this, MainActivity.class);
            intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pendingIntent = PendingIntent.getActivity(
                    this,
                    0,
                    intent,
                    PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
            );

            Intent prevIntent = new Intent(this, AuraPlaybackService.class).setAction(ACTION_PREV);
            PendingIntent prevPending = PendingIntent.getService(this, 1, prevIntent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

            Intent playPauseIntent = new Intent(this, AuraPlaybackService.class).setAction(ACTION_PLAY_PAUSE);
            PendingIntent playPausePending = PendingIntent.getService(this, 2, playPauseIntent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

            Intent nextIntent = new Intent(this, AuraPlaybackService.class).setAction(ACTION_NEXT);
            PendingIntent nextPending = PendingIntent.getService(this, 3, nextIntent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

            int playPauseIcon = isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play;
            String playPauseText = isPlaying ? "Pause" : "Play";

            androidx.core.app.NotificationCompat.Builder builder = new androidx.core.app.NotificationCompat.Builder(this, CHANNEL_ID)
                    .setSmallIcon(playPauseIcon)
                    .setContentTitle(currentTitle)
                    .setContentText(currentArtist)
                    .setContentIntent(pendingIntent)
                    .setOngoing(isPlaying)
                    .setVisibility(androidx.core.app.NotificationCompat.VISIBILITY_PUBLIC)
                    .setPriority(androidx.core.app.NotificationCompat.PRIORITY_LOW)
                    .addAction(android.R.drawable.ic_media_previous, "Previous", prevPending)
                    .addAction(playPauseIcon, playPauseText, playPausePending)
                    .addAction(android.R.drawable.ic_media_next, "Next", nextPending);

            if (mediaSession != null) {
                try {
                    builder.setStyle(new MediaStyleNotificationHelper.MediaStyle(mediaSession)
                            .setShowActionsInCompactView(0, 1, 2));
                } catch (Throwable t) {
                    Log.w(TAG, "MediaStyle fallback: " + t.getMessage());
                }
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, builder.build(), android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTIFICATION_ID, builder.build());
            }
        } catch (Exception e) {
            Log.w(TAG, "Error updating foreground notification: " + e.getMessage());
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && intent.getAction() != null) {
            String action = intent.getAction();
            Log.i(TAG, "AuraPlaybackService onStartCommand action: " + action);
            if (ACTION_START_FOREGROUND.equals(action)) {
                updateForegroundNotification(player != null && (player.isPlaying() || player.getPlayWhenReady()));
            } else if (ACTION_PLAY_PAUSE.equals(action)) {
                handleTogglePlayPause();
            } else if (ACTION_NEXT.equals(action)) {
                handleSkipNext();
            } else if (ACTION_PREV.equals(action)) {
                handleSkipPrevious();
            } else if (Intent.ACTION_MEDIA_BUTTON.equals(action)) {
                updateForegroundNotification(player != null && player.isPlaying());
            }
        }
        return super.onStartCommand(intent, flags, startId);
    }

    @Override
    @OptIn(markerClass = UnstableApi.class)
    public void onCreate() {
        super.onCreate();
        instance = this;
        mainHandler = new Handler(Looper.getMainLooper());
        Log.i(TAG, "Creating AuraPlaybackService with AndroidX Media3");

        createNotificationChannel();

        try {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "AURA::PlaybackWakeLock");
                wakeLock.setReferenceCounted(false);
            }
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
            if (wm != null) {
                int lockMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                        ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                        : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                wifiLock = wm.createWifiLock(lockMode, "AURA::PlaybackWifiLock");
                wifiLock.setReferenceCounted(false);
            }
        } catch (Exception e) {
            Log.w(TAG, "Power/Wifi lock setup fallback: " + e.getMessage());
        }

        // 1. Configure audio attributes with automatic audio focus handling
        AudioAttributes audioAttributes = new AudioAttributes.Builder()
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                .setUsage(C.USAGE_MEDIA)
                .build();

        // 2. Configure resilient buffering strategy (15s min, 60s max, 1.5s start buffer)
        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
                .setBufferDurationsMs(
                        15000, // min buffer ms
                        60000, // max buffer ms
                        1500,  // buffer for playback ms
                        3000   // buffer for playback after rebuffer ms
                )
                .setPrioritizeTimeOverSizeThresholds(true)
                .build();

        // 2b. Configure HttpDataSource with cross-protocol redirect support (HTTP loopback to HTTPS CDN)
        DefaultHttpDataSource.Factory httpDataSourceFactory = new DefaultHttpDataSource.Factory()
                .setUserAgent("AURA-Music/1.0.1 (Linux; Android 14; RMX3890; ExoPlayer 1.5.1)")
                .setAllowCrossProtocolRedirects(true)
                .setConnectTimeoutMs(15000)
                .setReadTimeoutMs(20000);

        DefaultDataSource.Factory dataSourceFactory = new DefaultDataSource.Factory(this, httpDataSourceFactory);

        // 2c. Configure high-precision 32-bit float audio renderer to eliminate 16-bit integer quantization noise
        DefaultRenderersFactory renderersFactory = new DefaultRenderersFactory(this)
                .setEnableAudioFloatOutput(true)
                .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_OFF);

        // 3. Build native ExoPlayer instance with network wake lock for background playback
        player = new ExoPlayer.Builder(this, renderersFactory)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(dataSourceFactory))
                .setAudioAttributes(audioAttributes, true) // true = handle audio focus & pause on calls
                .setHandleAudioBecomingNoisy(true)        // pause on headphone/bluetooth disconnect
                .setLoadControl(loadControl)
                .setWakeMode(C.WAKE_MODE_NETWORK)
                .build();

        // 4. Initialize native hardware Audio Effects Manager and attach to active player session
        audioEffectsManager = new AuraAudioEffectsManager(this);
        int initialSessionId = player.getAudioSessionId();
        if (initialSessionId > 0) {
            audioEffectsManager.attachToSession(initialSessionId);
        }

        // 5. Intent to open MainActivity when user taps the media notification
        Intent intent = new Intent(this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                this,
                0,
                intent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        // 6. ForwardingPlayer ensures Lock Screen & Bluetooth AVRCP ALWAYS see Next/Prev as enabled & route cleanly
        sessionPlayer = new ForwardingPlayer(player) {
            @Override
            public Player.Commands getAvailableCommands() {
                return super.getAvailableCommands().buildUpon()
                        .add(Player.COMMAND_PLAY_PAUSE)
                        .add(Player.COMMAND_PREPARE)
                        .add(Player.COMMAND_STOP)
                        .add(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
                        .add(Player.COMMAND_SEEK_TO_DEFAULT_POSITION)
                        .add(Player.COMMAND_SEEK_TO_NEXT)
                        .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
                        .add(Player.COMMAND_SEEK_TO_PREVIOUS)
                        .add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
                        .add(Player.COMMAND_SEEK_BACK)
                        .add(Player.COMMAND_SEEK_FORWARD)
                        .build();
            }

            @Override
            public boolean isCommandAvailable(int command) {
                if (command == Player.COMMAND_PLAY_PAUSE
                        || command == Player.COMMAND_PREPARE
                        || command == Player.COMMAND_STOP
                        || command == Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM
                        || command == Player.COMMAND_SEEK_TO_DEFAULT_POSITION
                        || command == Player.COMMAND_SEEK_TO_NEXT
                        || command == Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM
                        || command == Player.COMMAND_SEEK_TO_PREVIOUS
                        || command == Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM) {
                    return true;
                }
                return super.isCommandAvailable(command);
            }

            @Override
            public void seekToNext() {
                handleSkipNext();
            }

            @Override
            public void seekToNextMediaItem() {
                handleSkipNext();
            }

            @Override
            public void seekToPrevious() {
                handleSkipPrevious();
            }

            @Override
            public void seekToPreviousMediaItem() {
                handleSkipPrevious();
            }

            @Override
            public void play() {
                acquirePlaybackLocks();
                super.play();
            }
        };

        // 7. MediaSession Callback for Lock-Screen commands + Bluetooth AVRCP hardware button events
        MediaSession.Callback callback = new MediaSession.Callback() {
            @Override
            public MediaSession.ConnectionResult onConnect(MediaSession session, MediaSession.ControllerInfo controller) {
                MediaSession.ConnectionResult defaultResult = MediaSession.Callback.super.onConnect(session, controller);
                Player.Commands customCommands = defaultResult.availablePlayerCommands.buildUpon()
                        .add(Player.COMMAND_SEEK_TO_NEXT)
                        .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
                        .add(Player.COMMAND_SEEK_TO_PREVIOUS)
                        .add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
                        .add(Player.COMMAND_PLAY_PAUSE)
                        .add(Player.COMMAND_PREPARE)
                        .add(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
                        .build();
                return MediaSession.ConnectionResult.accept(defaultResult.availableSessionCommands, customCommands);
            }

            @Override
            public int onPlayerCommandRequest(MediaSession session, MediaSession.ControllerInfo controller, int playerCommand) {
                if (playerCommand == Player.COMMAND_SEEK_TO_NEXT || playerCommand == Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM) {
                    mainHandler.post(AuraPlaybackService.this::handleSkipNext);
                    return SessionResult.RESULT_SUCCESS;
                } else if (playerCommand == Player.COMMAND_SEEK_TO_PREVIOUS || playerCommand == Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM) {
                    mainHandler.post(AuraPlaybackService.this::handleSkipPrevious);
                    return SessionResult.RESULT_SUCCESS;
                }
                return MediaSession.Callback.super.onPlayerCommandRequest(session, controller, playerCommand);
            }

            @Override
            public boolean onMediaButtonEvent(MediaSession session, MediaSession.ControllerInfo controllerInfo, Intent mediaButtonEvent) {
                if (mediaButtonEvent != null && Intent.ACTION_MEDIA_BUTTON.equals(mediaButtonEvent.getAction())) {
                    KeyEvent keyEvent = mediaButtonEvent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
                    if (keyEvent != null && keyEvent.getAction() == KeyEvent.ACTION_DOWN && keyEvent.getRepeatCount() == 0) {
                        int keyCode = keyEvent.getKeyCode();
                        Log.i(TAG, "Bluetooth / MediaButton KeyEvent keyCode=" + keyCode);
                        if (keyCode == KeyEvent.KEYCODE_MEDIA_NEXT) {
                            mainHandler.post(AuraPlaybackService.this::handleSkipNext);
                            return true;
                        } else if (keyCode == KeyEvent.KEYCODE_MEDIA_PREVIOUS) {
                            mainHandler.post(AuraPlaybackService.this::handleSkipPrevious);
                            return true;
                        } else if (keyCode == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE || keyCode == KeyEvent.KEYCODE_HEADSETHOOK) {
                            mainHandler.post(AuraPlaybackService.this::handleTogglePlayPause);
                            return true;
                        } else if (keyCode == KeyEvent.KEYCODE_MEDIA_PLAY) {
                            mainHandler.post(() -> {
                                if (player != null) {
                                    acquirePlaybackLocks();
                                    if (player.getPlaybackState() == Player.STATE_IDLE) player.prepare();
                                    player.play();
                                    updateForegroundNotification(true);
                                }
                            });
                            return true;
                        } else if (keyCode == KeyEvent.KEYCODE_MEDIA_PAUSE || keyCode == KeyEvent.KEYCODE_MEDIA_STOP) {
                            mainHandler.post(() -> {
                                if (player != null) {
                                    player.pause();
                                    updateForegroundNotification(false);
                                }
                            });
                            return true;
                        }
                    }
                }
                return MediaSession.Callback.super.onMediaButtonEvent(session, controllerInfo, mediaButtonEvent);
            }
        };

        mediaSession = new MediaSession.Builder(this, sessionPlayer)
                .setSessionActivity(pendingIntent)
                .setCallback(callback)
                .build();

        // 8. Connect listener to bridge events to AuraExoPlayerPlugin & keep foreground alive across songs
        player.addListener(new Player.Listener() {
            @Override
            public void onMediaItemTransition(@Nullable androidx.media3.common.MediaItem mediaItem, int reason) {
                Log.i(TAG, "Media3 onMediaItemTransition reason=" + reason + " mediaId=" + (mediaItem != null ? mediaItem.mediaId : "null"));
                if (mediaItem != null && mediaItem.mediaMetadata != null) {
                    CharSequence title = mediaItem.mediaMetadata.title;
                    CharSequence artist = mediaItem.mediaMetadata.artist;
                    if (title != null && title.length() > 0) currentTitle = title.toString();
                    if (artist != null && artist.length() > 0) currentArtist = artist.toString();
                    boolean isPlaying = player != null && (player.isPlaying() || player.getPlayWhenReady());
                    updateForegroundNotification(isPlaying);
                    AuraWidgetProvider.updateAllWidgets(AuraPlaybackService.this, currentTitle, currentArtist, isPlaying);
                }
                AuraExoPlayerPlugin.notifyMediaItemTransition(mediaItem, reason);
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_BUFFERING || playbackState == Player.STATE_READY) {
                    if (player != null && player.getPlayWhenReady()) {
                        acquirePlaybackLocks();
                    }
                } else if (playbackState == Player.STATE_ENDED || playbackState == Player.STATE_IDLE) {
                    releasePlaybackLocks();
                }
                AuraExoPlayerPlugin.notifyPlaybackState(playbackState);
            }

            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                if (isPlaying) {
                    acquirePlaybackLocks();
                } else if (player == null || !player.getPlayWhenReady()) {
                    releasePlaybackLocks();
                }
                updateForegroundNotification(isPlaying);
                AuraWidgetProvider.updateAllWidgets(AuraPlaybackService.this, currentTitle, currentArtist, isPlaying);
                AuraExoPlayerPlugin.notifyIsPlaying(isPlaying);
            }

            @Override
            public void onAudioSessionIdChanged(int audioSessionId) {
                Log.i(TAG, "Media3 onAudioSessionIdChanged: " + audioSessionId);
                if (audioEffectsManager != null) {
                    audioEffectsManager.attachToSession(audioSessionId);
                }
                AuraExoPlayerPlugin.notifyAudioSessionChanged(audioSessionId);
            }

            @Override
            public void onTracksChanged(androidx.media3.common.Tracks tracks) {
                extractAndNotifyAudioFormat(tracks);
            }

            @Override
            public void onPlayerError(androidx.media3.common.PlaybackException error) {
                Log.e(TAG, "ExoPlayer playback error (" + error.errorCode + "): " + error.getMessage(), error);
                if (player != null && player.hasNextMediaItem()) {
                    Log.i(TAG, "Auto-advancing to next queued track in background after error");
                    player.seekToNextMediaItem();
                    player.prepare();
                    player.play();
                    return;
                }
                releasePlaybackLocks();
                try {
                    if (player != null) {
                        player.stop();
                    }
                } catch (Exception ignored) {}
                AuraExoPlayerPlugin.notifyError(error);
            }
        });

        Log.i(TAG, "✓ AndroidX Media3 ExoPlayer, ForwardingPlayer & MediaSession initialized successfully");
    }

    private void extractAndNotifyAudioFormat(androidx.media3.common.Tracks tracks) {
        if (tracks == null) return;
        for (androidx.media3.common.Tracks.Group group : tracks.getGroups()) {
            if (group.getType() == C.TRACK_TYPE_AUDIO && group.isSelected()) {
                for (int i = 0; i < group.length; i++) {
                    if (group.isTrackSelected(i)) {
                        androidx.media3.common.Format format = group.getTrackFormat(i);
                        AuraExoPlayerPlugin.notifyAudioFormatChanged(format);
                        return;
                    }
                }
            }
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "AURA Music Playback",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Shows playback controls and artwork on lock-screen and notification bar");
            channel.setShowBadge(false);
            channel.setSound(null, null);

            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    @Nullable
    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return mediaSession;
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        if (player == null || !player.getPlayWhenReady() || (!player.isPlaying() && player.getPlaybackState() != Player.STATE_BUFFERING)) {
            stopSelf();
        }
    }

    @Override
    public void onDestroy() {
        Log.i(TAG, "Destroying AuraPlaybackService");
        releasePlaybackLocks();
        if (audioEffectsManager != null) {
            audioEffectsManager.release();
            audioEffectsManager = null;
        }
        if (player != null) {
            player.stop();
            player.release();
            player = null;
        }
        if (mediaSession != null) {
            mediaSession.release();
            mediaSession = null;
        }
        sessionPlayer = null;
        instance = null;
        super.onDestroy();
    }
}
