package com.aura.app.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;
import android.widget.RemoteViews;

import androidx.media3.exoplayer.ExoPlayer;

import com.aura.app.AuraExoPlayerPlugin;
import com.aura.app.AuraPlaybackService;
import com.aura.app.MainActivity;
import com.aura.app.R;

/**
 * AuraWidgetProvider
 *
 * Native Android Home Screen interactive widget provider.
 * Connects directly to AuraPlaybackService to display track metadata,
 * album art, and handle 1-touch background transport controls.
 */
public class AuraWidgetProvider extends AppWidgetProvider {

    private static final String TAG = "AuraWidgetProvider";

    public static final String ACTION_WIDGET_PLAY_PAUSE = "com.aura.app.ACTION_WIDGET_PLAY_PAUSE";
    public static final String ACTION_WIDGET_NEXT = "com.aura.app.ACTION_WIDGET_NEXT";
    public static final String ACTION_WIDGET_PREV = "com.aura.app.ACTION_WIDGET_PREV";

    private static String lastTitle = "AURA Music";
    private static String lastArtist = "Master Audio Player";
    private static boolean lastIsPlaying = false;

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId, lastTitle, lastArtist, lastIsPlaying);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);

        String action = intent.getAction();
        if (action == null) return;

        AuraPlaybackService service = AuraPlaybackService.getInstance();
        ExoPlayer player = service != null ? service.getPlayer() : null;

        if (ACTION_WIDGET_PLAY_PAUSE.equals(action)) {
            Log.i(TAG, "Widget play/pause action received");
            if (service != null) {
                service.handleTogglePlayPause();
            } else {
                AuraExoPlayerPlugin.notifySessionAction("playPause");
            }
        } else if (ACTION_WIDGET_NEXT.equals(action)) {
            Log.i(TAG, "Widget next action received");
            if (service != null) {
                service.handleSkipNext();
            } else {
                AuraExoPlayerPlugin.notifySessionAction("next");
            }
        } else if (ACTION_WIDGET_PREV.equals(action)) {
            Log.i(TAG, "Widget prev action received");
            if (service != null) {
                service.handleSkipPrevious();
            } else {
                AuraExoPlayerPlugin.notifySessionAction("prev");
            }
        }
    }

    private static void updateAppWidget(
            Context context,
            AppWidgetManager appWidgetManager,
            int appWidgetId,
            String title,
            String artist,
            boolean isPlaying
    ) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_aura_player);

        // 1. Text & State
        views.setTextViewText(R.id.widget_title, title != null && !title.isEmpty() ? title : "AURA Music");
        views.setTextViewText(R.id.widget_artist, artist != null && !artist.isEmpty() ? artist : "High-Fidelity Master");
        views.setImageViewResource(
                R.id.widget_btn_play_pause,
                isPlaying ? R.drawable.ic_widget_pause : R.drawable.ic_widget_play
        );

        // 2. Open Main Activity on widget tap
        Intent openAppIntent = new Intent(context, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent openAppPendingIntent = PendingIntent.getActivity(context, 0, openAppIntent, flags);
        views.setOnClickPendingIntent(R.id.widget_container, openAppPendingIntent);
        views.setOnClickPendingIntent(R.id.widget_text_container, openAppPendingIntent);
        views.setOnClickPendingIntent(R.id.widget_artwork, openAppPendingIntent);

        // 3. Play/Pause Action
        Intent playPauseIntent = new Intent(context, AuraWidgetProvider.class);
        playPauseIntent.setAction(ACTION_WIDGET_PLAY_PAUSE);
        PendingIntent playPausePending = PendingIntent.getBroadcast(context, 1, playPauseIntent, flags);
        views.setOnClickPendingIntent(R.id.widget_btn_play_pause, playPausePending);

        // 4. Next Action
        Intent nextIntent = new Intent(context, AuraWidgetProvider.class);
        nextIntent.setAction(ACTION_WIDGET_NEXT);
        PendingIntent nextPending = PendingIntent.getBroadcast(context, 2, nextIntent, flags);
        views.setOnClickPendingIntent(R.id.widget_btn_next, nextPending);

        // 5. Prev Action
        Intent prevIntent = new Intent(context, AuraWidgetProvider.class);
        prevIntent.setAction(ACTION_WIDGET_PREV);
        PendingIntent prevPending = PendingIntent.getBroadcast(context, 3, prevIntent, flags);
        views.setOnClickPendingIntent(R.id.widget_btn_prev, prevPending);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    /**
     * Broadcast update to all active widget instances on the device
     */
    public static void updateAllWidgets(Context context, String title, String artist, boolean isPlaying) {
        lastTitle = title;
        lastArtist = artist;
        lastIsPlaying = isPlaying;

        try {
            AppWidgetManager appWidgetManager = AppWidgetManager.getInstance(context);
            ComponentName widgetComponent = new ComponentName(context, AuraWidgetProvider.class);
            int[] appWidgetIds = appWidgetManager.getAppWidgetIds(widgetComponent);

            if (appWidgetIds != null && appWidgetIds.length > 0) {
                for (int id : appWidgetIds) {
                    updateAppWidget(context, appWidgetManager, id, title, artist, isPlaying);
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed to update widgets: " + e.getMessage());
        }
    }
}

