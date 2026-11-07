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
        WebView.setWebContentsDebuggingEnabled(true);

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
                            "document.documentElement.style.setProperty('--android-status-bar', '" + topDp + "px');" +
                            "document.documentElement.style.setProperty('--android-nav-bar', '" + bottomDp + "px');",
                            null
                        );
                    });
                }
                return windowInsets;
            });
        } catch (Exception e) {
            Log.w(TAG, "Edge-to-edge window insets configuration fallback: " + e.getMessage());
        }

        // Start embedded local Android backend
        try {
            embeddedServer = new AuraEmbeddedServer(this);
            boolean started = embeddedServer.start();
            if (started) {
                AuraBackendPlugin.setServer(embeddedServer);
                Log.i(TAG, "✓ AURA Embedded Backend started successfully on " + embeddedServer.getApiBaseUrl());
            } else {
                Log.e(TAG, "Failed to start AURA Embedded Backend.");
            }
        } catch (Exception e) {
            Log.e(TAG, "Exception starting AURA Embedded Backend: " + e.getMessage(), e);
        }

        // Configure WebView settings to permit loopback HTTP communication and uninterrupted audio streaming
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
        if (embeddedServer != null) {
            embeddedServer.stop();
            embeddedServer = null;
        }
        super.onDestroy();
    }
}
