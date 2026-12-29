package com.aura.app;

import android.os.Bundle;
import android.util.Log;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.graphics.Insets;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final String TAG = "MainActivity";
    private AuraEmbeddedServer embeddedServer;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Register native custom Capacitor plugins before super.onCreate
        registerPlugin(AuraBackendPlugin.class);
        registerPlugin(AuraExoPlayerPlugin.class);

        super.onCreate(savedInstanceState);
        boolean isDebuggable = (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (isDebuggable) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        // Configure edge-to-edge system insets (Capacitor 8 / Android 14)
        try {
            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (v, windowInsets) -> {
                Insets insets = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars());
                float density = getResources().getDisplayMetrics().density;
                int topDp = Math.round(insets.top / density);
                int bottomDp = Math.round(insets.bottom / density);
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().post(() -> {
                        getBridge().getWebView().evaluateJavascript(
                                "document.documentElement.style.setProperty('--android-status-bar', '" + topDp + "px');"
                                        +
                                        "document.documentElement.style.setProperty('--android-nav-bar', '" + bottomDp
                                        + "px');",
                                null);
                    });
                }
                return windowInsets;
            });
        } catch (Exception e) {
            Log.w(TAG, "Edge-to-edge window insets configuration fallback: " + e.getMessage());
        }

        // Start embedded local Android backend on a worker thread so Activity launch &
        // WebView first paint never stall
        AuraEmbeddedServer existing = AuraBackendPlugin.getServer();
        if (existing != null && existing.isRunning()) {
            embeddedServer = existing;
            Log.i(TAG, "✓ Reusing active AURA Embedded Backend on " + embeddedServer.getApiBaseUrl());
        } else {
            new Thread(() -> {
                try {
                    AuraEmbeddedServer srv = new AuraEmbeddedServer(getApplicationContext());
                    if (srv.start()) {
                        embeddedServer = srv;
                        AuraBackendPlugin.setServer(srv);
                        Log.i(TAG, "✓ AURA Embedded Backend started asynchronously on " + srv.getApiBaseUrl());
                    } else {
                        Log.e(TAG, "Failed to start AURA Embedded Backend.");
                    }
                } catch (Exception e) {
                    Log.e(TAG, "Exception starting AURA Embedded Backend: " + e.getMessage(), e);
                }
            }, "aura-embedded-boot").start();
        }

        // Configure WebView settings to permit loopback HTTP communication and
        // uninterrupted audio streaming
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            webView.getSettings().setDomStorageEnabled(true);
            webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
            webView.setBackgroundColor(android.graphics.Color.parseColor("#07070a"));
        }

        // Switch window theme from splash to app theme
        setTheme(R.style.AppTheme_NoActionBar);
    }

    @Override
    public void onResume() {
        super.onResume();
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().onResume();
            getBridge().getWebView().postInvalidate();
        }
    }

    @Override
    public void onDestroy() {
        // Keep embedded server alive while AuraPlaybackService is playing in background
        AuraPlaybackService svc = AuraPlaybackService.getInstance();
        boolean isBgPlaying = svc != null && svc.getPlayer() != null
                && (svc.getPlayer().isPlaying() || svc.getPlayer().getPlayWhenReady());
        if (embeddedServer != null && !isBgPlaying) {
            embeddedServer.stop();
            AuraBackendPlugin.setServer(null);
            embeddedServer = null;
        }
        super.onDestroy();
    }
}
