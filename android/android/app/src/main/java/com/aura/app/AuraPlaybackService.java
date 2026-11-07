package com.aura.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import androidx.media3.session.MediaStyleNotificationHelper;
import androidx.media3.session.SessionResult;

/**
 * AuraPlaybackService
 *
 * AndroidX Media3 MediaSessionService managing background playback,
 * system media notifications, lock-screen controls, and audio focus.
 */
public class AuraPlaybackService extends MediaSessionService {

    private static final String TAG = "AuraPlaybackService";
    public static final String CHANNEL_ID = "aura_playback_channel";
    public static final int NOTIFICATION_ID = 1001;

    private static AuraPlaybackService instance;
    private ExoPlayer player;
    private MediaSession mediaSession;
    private AuraAudioEffectsManager audioEffectsManager;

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
        boolean isPlaying = player != null && player.isPlaying();
        updateForegroundNotification(isPlaying);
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

            Intent prevIntent = new Intent(this, AuraPlaybackService.class).setAction("com.aura.app.ACTION_PREV");
            PendingIntent prevPending = PendingIntent.getService(this, 1, prevIntent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

            Intent playPauseIntent = new Intent(this, AuraPlaybackService.class).setAction("com.aura.app.ACTION_PLAY_PAUSE");
            PendingIntent playPausePending = PendingIntent.getService(this, 2, playPauseIntent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

            Intent nextIntent = new Intent(this, AuraPlaybackService.class).setAction("com.aura.app.ACTION_NEXT");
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
            if ("com.aura.app.ACTION_PLAY_PAUSE".equals(action)) {
                if (player != null) {
                    if (player.isPlaying()) {
                        player.pause();
                    } else {
                        player.play();
                    }
                    updateForegroundNotification(player.isPlaying());
                }
            } else if ("com.aura.app.ACTION_NEXT".equals(action)) {
                if (player != null && player.hasNextMediaItem()) {
                    player.seekToNextMediaItem();
                } else {
                    AuraExoPlayerPlugin.notifySessionAction("next");
                }
            } else if ("com.aura.app.ACTION_PREV".equals(action)) {
                if (player != null && player.hasPreviousMediaItem()) {
                    player.seekToPreviousMediaItem();
                } else {
                    AuraExoPlayerPlugin.notifySessionAction("prev");
                }
            }
        }
        return super.onStartCommand(intent, flags, startId);
    }

    @Override
    @OptIn(markerClass = UnstableApi.class)
    public void onCreate() {
        super.onCreate();
        instance = this;
        Log.i(TAG, "Creating AuraPlaybackService with AndroidX Media3");

        createNotificationChannel();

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

        // 3. Build native ExoPlayer instance with network wake lock for background playback
        player = new ExoPlayer.Builder(this)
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

        // 6. Build MediaSession tied to player with action interceptor
        MediaSession.Callback callback = new MediaSession.Callback() {
            @Override
            public MediaSession.ConnectionResult onConnect(MediaSession session, MediaSession.ControllerInfo controller) {
                MediaSession.ConnectionResult defaultResult = MediaSession.Callback.super.onConnect(session, controller);
                Player.Commands customCommands = defaultResult.availablePlayerCommands.buildUpon()
                        .add(Player.COMMAND_SEEK_TO_NEXT)
                        .add(Player.COMMAND_SEEK_TO_PREVIOUS)
                        .add(Player.COMMAND_PLAY_PAUSE)
                        .add(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
                        .build();
                return MediaSession.ConnectionResult.accept(defaultResult.availableSessionCommands, customCommands);
            }

            @Override
            public int onPlayerCommandRequest(MediaSession session, MediaSession.ControllerInfo controller, int playerCommand) {
                if (playerCommand == Player.COMMAND_SEEK_TO_NEXT) {
                    if (player != null && player.hasNextMediaItem()) {
                        player.seekToNextMediaItem();
                    } else {
                        AuraExoPlayerPlugin.notifySessionAction("next");
                    }
                    return SessionResult.RESULT_SUCCESS;
                } else if (playerCommand == Player.COMMAND_SEEK_TO_PREVIOUS) {
                    if (player != null && player.hasPreviousMediaItem()) {
                        player.seekToPreviousMediaItem();
                    } else {
                        AuraExoPlayerPlugin.notifySessionAction("prev");
                    }
                    return SessionResult.RESULT_SUCCESS;
                }
                return MediaSession.Callback.super.onPlayerCommandRequest(session, controller, playerCommand);
            }
        };

        mediaSession = new MediaSession.Builder(this, player)
                .setSessionActivity(pendingIntent)
                .setCallback(callback)
                .build();

        // 7. Connect listener to bridge events to AuraExoPlayerPlugin
        player.addListener(new Player.Listener() {
            @Override
            public void onMediaItemTransition(@Nullable androidx.media3.common.MediaItem mediaItem, int reason) {
                Log.i(TAG, "Media3 onMediaItemTransition reason=" + reason);
                if (mediaItem != null && mediaItem.mediaMetadata != null) {
                    CharSequence title = mediaItem.mediaMetadata.title;
                    CharSequence artist = mediaItem.mediaMetadata.artist;
                    if (title != null && title.length() > 0) currentTitle = title.toString();
                    if (artist != null && artist.length() > 0) currentArtist = artist.toString();
                    updateForegroundNotification(player != null && player.isPlaying());
                }
                AuraExoPlayerPlugin.notifyMediaItemTransition(mediaItem, reason);
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                AuraExoPlayerPlugin.notifyPlaybackState(playbackState);
            }

            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                updateForegroundNotification(isPlaying);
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
                try {
                    if (player != null) {
                        player.stop();
                    }
                } catch (Exception ignored) {}
                AuraExoPlayerPlugin.notifyError(error);
            }
        });

        Log.i(TAG, "✓ AndroidX Media3 ExoPlayer & MediaSession initialized successfully");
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
    public void onDestroy() {
        Log.i(TAG, "Destroying AuraPlaybackService");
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
        instance = null;
        super.onDestroy();
    }
}
