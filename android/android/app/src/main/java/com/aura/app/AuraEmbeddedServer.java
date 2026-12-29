package com.aura.app;

import android.content.Context;
import android.util.Base64;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.spec.SecretKeySpec;

/**
 * AURA Android Embedded Local Micro-Server
 *
 * Runs a lightweight, zero-dependency HTTP REST service bound strictly to 127.0.0.1 loopback.
 * Serves the identical API endpoints expected by the React frontend, backed by the persistent
 * SQLite database via AuraDatabaseHelper and live online music provider resolution (JioSaavn / iTunes).
 */
public class AuraEmbeddedServer {

    private static final String TAG = "AuraEmbeddedServer";
    private static final byte[] SAAVN_DES_KEY = "38346591".getBytes(StandardCharsets.UTF_8);
    private static final long TRENDING_CACHE_TTL_MS = 5 * 60 * 1000L;
    private static class TrendingCacheEntry {
        final String jsonArrayStr;
        final long timestampMs;
        TrendingCacheEntry(String jsonArrayStr, long timestampMs) {
            this.jsonArrayStr = jsonArrayStr;
            this.timestampMs = timestampMs;
        }
    }
    private final Map<String, String> streamUrlCache = new ConcurrentHashMap<>();
    private final Map<String, JSONObject> albumCache = new ConcurrentHashMap<>();
    private final Map<String, TrendingCacheEntry> trendingCache = new ConcurrentHashMap<>();

    private final Context context;
    private final AuraDatabaseHelper dbHelper;
    private ServerSocket serverSocket;
    private ExecutorService threadPool;
    private volatile boolean isRunning = false;
    private int boundPort = 4000;
    private volatile String loopbackAuthToken;

    public AuraEmbeddedServer(Context context) {
        this.context = context.getApplicationContext();
        this.dbHelper = AuraDatabaseHelper.getInstance(this.context);
        this.loopbackAuthToken = generateSecureToken();
    }

    private String generateSecureToken() {
        byte[] tokenBytes = new byte[32];
        new SecureRandom().nextBytes(tokenBytes);
        return Base64.encodeToString(tokenBytes, Base64.NO_WRAP | Base64.URL_SAFE).trim();
    }

    public synchronized void rotateLoopbackToken() {
        this.loopbackAuthToken = generateSecureToken();
    }

    public String getLoopbackToken() {
        return loopbackAuthToken;
    }

    public boolean isAllowedOrigin(String origin) {
        if (origin == null || origin.trim().isEmpty()) {
            return false;
        }
        String clean = origin.trim().toLowerCase();
        return clean.equals("http://localhost") ||
               clean.startsWith("http://localhost:") ||
               clean.equals("capacitor://localhost") ||
               clean.equals("https://localhost") ||
               clean.startsWith("https://localhost:") ||
               clean.equals("http://127.0.0.1") ||
               clean.startsWith("http://127.0.0.1:");
    }

    public boolean isValidLoopbackToken(String candidate) {
        if (candidate == null || candidate.trim().isEmpty() || loopbackAuthToken == null) {
            return false;
        }
        byte[] a = candidate.trim().getBytes(StandardCharsets.UTF_8);
        byte[] b = loopbackAuthToken.getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(a, b);
    }

    public boolean isPublicEndpoint(String method, String path) {
        if ("/api/v1/health".equals(path) || "/health".equals(path)) {
            return true;
        }
        // Streaming, recommendations, library, downloads and public catalog/search endpoints
        if ("GET".equalsIgnoreCase(method)) {
            if (path.startsWith("/api/v1/tracks/online/search") ||
                path.startsWith("/api/v1/tracks/online/suggest") ||
                path.startsWith("/api/v1/tracks/online/trending") ||
                path.startsWith("/api/v1/tracks/search/all") ||
                path.startsWith("/api/v1/tracks/online/artist/") ||
                path.startsWith("/api/v1/tracks/online/album/") ||
                path.startsWith("/api/v1/recommendations") ||
                path.startsWith("/api/v1/tracks/me/") ||
                path.startsWith("/api/v1/downloads") ||
                path.startsWith("/api/v1/playlists") ||
                (path.startsWith("/api/v1/tracks/online/") && path.endsWith("/stream")) ||
                (path.startsWith("/api/v1/tracks/") && path.endsWith("/stream")) ||
                "/api/v1/tracks".equals(path)) {
                return true;
            }
        }
        if ("POST".equalsIgnoreCase(method)) {
            if (path.startsWith("/api/v1/recommendations/events") ||
                path.startsWith("/api/v1/recommendations/feedback") ||
                (path.startsWith("/api/v1/tracks/") && path.endsWith("/like")) ||
                path.startsWith("/api/v1/downloads") ||
                path.startsWith("/api/v1/playlists") ||
                "/api/v1/users/migrate-guest".equals(path)) {
                return true;
            }
        }
        if ("DELETE".equalsIgnoreCase(method)) {
            if ((path.startsWith("/api/v1/tracks/") && path.endsWith("/like")) ||
                path.startsWith("/api/v1/downloads") ||
                path.startsWith("/api/v1/playlists")) {
                return true;
            }
        }
        if ("PUT".equalsIgnoreCase(method)) {
            if (path.startsWith("/api/v1/playlists")) {
                return true;
            }
        }
        return false;
    }

    public synchronized boolean start() {
        if (isRunning) {
            Log.i(TAG, "AuraEmbeddedServer already running on port " + boundPort);
            return true;
        }

        // Try binding port 4000; fallback to 4001..=4010 if occupied
        int port = 4000;
        boolean bound = false;
        while (port <= 4010) {
            try {
                serverSocket = new ServerSocket(port, 50, InetAddress.getByName("127.0.0.1"));
                boundPort = port;
                bound = true;
                break;
            } catch (Exception e) {
                Log.w(TAG, "Port " + port + " unavailable on loopback, trying next...");
                port++;
            }
        }

        if (!bound) {
            Log.e(TAG, "Could not bind embedded server on loopback ports 4000-4010.");
            return false;
        }

        isRunning = true;
        threadPool = Executors.newCachedThreadPool();

        threadPool.execute(() -> {
            Log.i(TAG, "⚡ AURA Android Embedded Backend running on http://127.0.0.1:" + boundPort + "/api/v1");
            while (isRunning && serverSocket != null && !serverSocket.isClosed()) {
                try {
                    Socket client = serverSocket.accept();
                    threadPool.execute(() -> handleClient(client));
                } catch (Exception e) {
                    if (isRunning) {
                        Log.w(TAG, "Socket accept error: " + e.getMessage());
                    }
                }
            }
        });

        return true;
    }

    public synchronized void stop() {
        isRunning = false;
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (Exception ignored) {}
            serverSocket = null;
        }
        if (threadPool != null) {
            threadPool.shutdownNow();
            threadPool = null;
        }
        Log.i(TAG, "AuraEmbeddedServer stopped cleanly.");
    }

    public boolean isRunning() {
        return isRunning;
    }

    public int getBoundPort() {
        return boundPort;
    }

    public String getApiBaseUrl() {
        return "http://127.0.0.1:" + boundPort + "/api/v1";
    }

    private static String readHeaderLine(BufferedInputStream bis) throws Exception {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        int prev = -1;
        int b;
        while ((b = bis.read()) != -1) {
            if (b == '\n') {
                break;
            }
            if (prev == '\r') {
                baos.write(prev);
            }
            if (b != '\r') {
                baos.write(b);
            }
            prev = b;
        }
        if (b == -1 && baos.size() == 0) {
            return null;
        }
        return baos.toString(StandardCharsets.UTF_8.name());
    }

    private void handleClient(Socket socket) {
        try {
            socket.setSoTimeout(8000);
            BufferedInputStream bis = new BufferedInputStream(socket.getInputStream());
            OutputStream os = socket.getOutputStream();

            String requestLine = readHeaderLine(bis);
            if (requestLine == null || requestLine.isEmpty()) {
                socket.close();
                return;
            }

            String[] parts = requestLine.split(" ");
            if (parts.length < 2) {
                socket.close();
                return;
            }

            String method = parts[0].toUpperCase();
            String fullUri = parts[1];

            // Parse headers
            Map<String, String> headers = new HashMap<>();
            String headerLine;
            int contentLength = 0;
            while ((headerLine = readHeaderLine(bis)) != null && !headerLine.isEmpty()) {
                int colon = headerLine.indexOf(':');
                if (colon > 0) {
                    String name = headerLine.substring(0, colon).trim().toLowerCase();
                    String value = headerLine.substring(colon + 1).trim();
                    headers.put(name, value);
                    if ("content-length".equals(name)) {
                        try {
                            contentLength = Integer.parseInt(value);
                        } catch (Exception ignored) {}
                    }
                }
            }

            // Read exact byte count for request body (prevents UTF-8 char vs byte length mismatch timeouts!)
            String body = "";
            if (contentLength > 0) {
                // Enforce maximum request body limit of 1MB to prevent memory exhaustion
                if (contentLength > 1048576) {
                    sendResponse(os, HttpResponse.payloadTooLarge("Payload exceeds maximum permitted size of 1MB"), headers.get("origin"));
                    socket.close();
                    return;
                }
                byte[] bodyBytes = new byte[contentLength];
                int read = 0;
                while (read < contentLength) {
                    int r = bis.read(bodyBytes, read, contentLength - read);
                    if (r == -1) break;
                    read += r;
                }
                body = new String(bodyBytes, 0, read, StandardCharsets.UTF_8);
            }

            String origin = headers.get("origin");
            String secFetchSite = headers.get("sec-fetch-site");
            String authHeader = headers.get("x-aura-loopback-token");
            if (authHeader == null || authHeader.isEmpty()) {
                String auth = headers.get("authorization");
                if (auth != null && auth.startsWith("Bearer ")) {
                    authHeader = auth.substring("Bearer ".length()).trim();
                }
            }

            // Reject cross-site fetch requests unless coming from an explicitly trusted local/Capacitor origin
            if ("cross-site".equalsIgnoreCase(secFetchSite) && !isAllowedOrigin(origin)) {
                Log.w(TAG, "Rejected cross-site request from origin=" + origin + " uri=" + fullUri);
                sendResponse(os, HttpResponse.forbidden("Cross-site requests are rejected"), origin);
                socket.close();
                return;
            }

            // Origin validation if Origin header is present
            if (origin != null && !origin.isEmpty() && !isAllowedOrigin(origin)) {
                Log.w(TAG, "Rejected untrusted origin=" + origin + " uri=" + fullUri);
                sendResponse(os, HttpResponse.forbidden("Untrusted origin rejected"), null);
                socket.close();
                return;
            }

            // Handle CORS Preflight
            if ("OPTIONS".equalsIgnoreCase(method)) {
                if (origin != null && !isAllowedOrigin(origin)) {
                    sendResponse(os, HttpResponse.forbidden("CORS preflight origin not allowed"), null);
                } else {
                    HttpResponse preflight = new HttpResponse(204, "No Content", "text/plain", "");
                    sendResponse(os, preflight, origin);
                }
                socket.close();
                return;
            }

            // Content-Type validation for state-changing requests with body
            if (("POST".equalsIgnoreCase(method) || "PUT".equalsIgnoreCase(method) || "PATCH".equalsIgnoreCase(method)) && contentLength > 0) {
                String ctype = headers.get("content-type");
                if (ctype == null || (!ctype.toLowerCase().contains("application/json") && !ctype.toLowerCase().contains("application/x-www-form-urlencoded") && !ctype.toLowerCase().contains("multipart/form-data"))) {
                    sendResponse(os, HttpResponse.unsupportedMediaType("Unsupported Content-Type"), origin);
                    socket.close();
                    return;
                }
            }

            // Route request
            String rawPath = fullUri;
            String query = "";
            int qIndex = fullUri.indexOf('?');
            if (qIndex != -1) {
                rawPath = fullUri.substring(0, qIndex);
                query = fullUri.substring(qIndex + 1);
            }

            // Endpoint authentication check for non-public endpoints
            if (!isPublicEndpoint(method, rawPath)) {
                if (authHeader == null || !isValidLoopbackToken(authHeader)) {
                    sendResponse(os, HttpResponse.unauthorized("Authentication required: valid X-Aura-Loopback-Token required"), origin);
                    socket.close();
                    return;
                }
            }

            Map<String, String> queryParams = parseQuery(query);
            HttpResponse response = dispatch(method, rawPath, queryParams, body, headers);
            sendResponse(os, response, origin);

            socket.close();
        } catch (Exception e) {
            Log.w(TAG, "handleClient error: " + e.getMessage());
            try {
                socket.close();
            } catch (Exception ignored) {}
        }
    }

    private Map<String, String> parseQuery(String query) {
        Map<String, String> map = new HashMap<>();
        if (query == null || query.isEmpty()) return map;
        String[] pairs = query.split("&");
        for (String pair : pairs) {
            int idx = pair.indexOf('=');
            if (idx > 0) {
                try {
                    String key = URLDecoder.decode(pair.substring(0, idx), "UTF-8");
                    String val = URLDecoder.decode(pair.substring(idx + 1), "UTF-8");
                    map.put(key, val);
                } catch (Exception ignored) {}
            }
        }
        return map;
    }

    private static class HttpResponse {
        int statusCode;
        String statusText;
        String contentType;
        String body;
        Map<String, String> headers = new HashMap<>();

        HttpResponse(int code, String text, String type, String body) {
            this.statusCode = code;
            this.statusText = text;
            this.contentType = type;
            this.body = body;
        }

        static HttpResponse redirect(String location) {
            HttpResponse resp = new HttpResponse(302, "Found", "text/plain", "");
            resp.headers.put("Location", location);
            return resp;
        }

        static HttpResponse json(int code, String text, JSONObject json) {
            return new HttpResponse(code, text, "application/json; charset=utf-8", json.toString());
        }

        static HttpResponse ok(JSONObject json) {
            return json(200, "OK", json);
        }

        static HttpResponse notFound(String msg) {
            try {
                JSONObject err = new JSONObject();
                err.put("success", false);
                JSONObject e = new JSONObject();
                e.put("code", "NOT_FOUND");
                e.put("message", msg);
                err.put("error", e);
                return json(404, "Not Found", err);
            } catch (Exception e) {
                return new HttpResponse(404, "Not Found", "application/json", "{\"success\":false}");
            }
        }

        static HttpResponse badRequest(String msg) {
            try {
                JSONObject err = new JSONObject();
                err.put("success", false);
                JSONObject e = new JSONObject();
                e.put("code", "BAD_REQUEST");
                e.put("message", msg);
                err.put("error", e);
                return json(400, "Bad Request", err);
            } catch (Exception e) {
                return new HttpResponse(400, "Bad Request", "application/json", "{\"success\":false}");
            }
        }

        static HttpResponse unauthorized(String msg) {
            try {
                JSONObject err = new JSONObject();
                err.put("success", false);
                JSONObject e = new JSONObject();
                e.put("code", "UNAUTHORIZED");
                e.put("message", msg);
                err.put("error", e);
                return json(401, "Unauthorized", err);
            } catch (Exception e) {
                return new HttpResponse(401, "Unauthorized", "application/json", "{\"success\":false,\"error\":\"Unauthorized\"}");
            }
        }

        static HttpResponse forbidden(String msg) {
            try {
                JSONObject err = new JSONObject();
                err.put("success", false);
                JSONObject e = new JSONObject();
                e.put("code", "FORBIDDEN");
                e.put("message", msg);
                err.put("error", e);
                return json(403, "Forbidden", err);
            } catch (Exception e) {
                return new HttpResponse(403, "Forbidden", "application/json", "{\"success\":false,\"error\":\"Forbidden\"}");
            }
        }

        static HttpResponse payloadTooLarge(String msg) {
            try {
                JSONObject err = new JSONObject();
                err.put("success", false);
                JSONObject e = new JSONObject();
                e.put("code", "PAYLOAD_TOO_LARGE");
                e.put("message", msg);
                err.put("error", e);
                return json(413, "Payload Too Large", err);
            } catch (Exception e) {
                return new HttpResponse(413, "Payload Too Large", "application/json", "{\"success\":false}");
            }
        }

        static HttpResponse unsupportedMediaType(String msg) {
            try {
                JSONObject err = new JSONObject();
                err.put("success", false);
                JSONObject e = new JSONObject();
                e.put("code", "UNSUPPORTED_MEDIA_TYPE");
                e.put("message", msg);
                err.put("error", e);
                return json(415, "Unsupported Media Type", err);
            } catch (Exception e) {
                return new HttpResponse(415, "Unsupported Media Type", "application/json", "{\"success\":false}");
            }
        }
    }

    private HttpResponse dispatch(String method, String path, Map<String, String> query, String body) {
        return dispatch(method, path, query, body, null);
    }

    private HttpResponse dispatch(String method, String path, Map<String, String> query, String body, Map<String, String> headers) {
        try {
            // Resolve User Account ID for permanent per-user SQLite scoping
            String userId = headers != null ? headers.get("x-aura-user-id") : null;
            if (userId == null || userId.trim().isEmpty()) {
                userId = headers != null ? headers.get("x-user-id") : null;
            }
            if (userId == null || userId.trim().isEmpty()) {
                userId = "guest-user-aura";
            }
            // Healthcheck
            if ("/api/v1/health".equals(path) || "/health".equals(path)) {
                JSONObject health = new JSONObject();
                health.put("status", "ok");
                health.put("platform", "android-embedded");
                health.put("port", boundPort);
                health.put("timestamp", String.valueOf(System.currentTimeMillis()));
                return HttpResponse.ok(health);
            }

            // --- TRACKS ---
            if ("/api/v1/tracks".equals(path) && "GET".equals(method)) {
                String q = query.get("q");
                JSONArray tracks = dbHelper.getAllTracks(q);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", tracks);
                return HttpResponse.ok(res);
            }

            // Online Trending: GET /api/v1/tracks/online/trending
            if ("/api/v1/tracks/online/trending".equals(path) && "GET".equals(method)) {
                String lang = query.get("language");
                if (lang == null) lang = query.get("genre");
                int limit = 30;
                try { if (query.get("limit") != null) limit = Integer.parseInt(query.get("limit")); } catch (Exception ignored) {}
                JSONArray tracks = getOnlineTrending(lang != null ? lang : "All", limit);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", tracks);
                return HttpResponse.ok(res);
            }

            // Online Search: GET /api/v1/tracks/online/search
            if ("/api/v1/tracks/online/search".equals(path) && "GET".equals(method)) {
                String q = query.get("q");
                String lang = query.get("language");
                int limit = 45;
                try { if (query.get("limit") != null) limit = Math.max(Integer.parseInt(query.get("limit")), 45); } catch (Exception ignored) {}
                JSONObject bundle = searchOnlineCatalog(q, lang, limit);
                JSONArray tracks = bundle.optJSONArray("tracks");
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", tracks != null ? tracks : new JSONArray());
                res.put("bundle", bundle);
                return HttpResponse.ok(res);
            }

            // Predictive Search Suggestions: GET /api/v1/tracks/online/suggest?q=...
            if ("/api/v1/tracks/online/suggest".equals(path) && "GET".equals(method)) {
                String q = query.get("q");
                JSONObject suggestions = getOnlineSuggestions(q);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", suggestions);
                return HttpResponse.ok(res);
            }

            // Unified search: GET /api/v1/tracks/search/all?q=...
            if ("/api/v1/tracks/search/all".equals(path) && "GET".equals(method)) {
                String q = query.get("q");
                int limit = 30;
                try { if (query.get("limit") != null) limit = Integer.parseInt(query.get("limit")); } catch (Exception ignored) {}
                JSONObject onlineBundle = searchOnlineCatalog(q, null, limit);
                JSONObject localSearch = dbHelper.searchAll(q);

                JSONArray mergedTracks = new JSONArray();
                if (localSearch != null) {
                    JSONArray lt = localSearch.optJSONArray("tracks");
                    if (lt != null) {
                        for (int i = 0; i < lt.length(); i++) mergedTracks.put(lt.getJSONObject(i));
                    }
                }
                JSONArray ot = onlineBundle.optJSONArray("tracks");
                if (ot != null) {
                    for (int i = 0; i < ot.length(); i++) mergedTracks.put(ot.getJSONObject(i));
                }

                JSONObject mergedBundle = new JSONObject();
                mergedBundle.put("tracks", mergedTracks);
                mergedBundle.put("artists", onlineBundle.optJSONArray("artists"));
                mergedBundle.put("albums", onlineBundle.optJSONArray("albums"));

                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", mergedTracks);
                res.put("bundle", mergedBundle);
                return HttpResponse.ok(res);
            }

            // --- RECOMMENDATIONS ENDPOINTS ---
            if ("/api/v1/recommendations/events".equals(path) && "POST".equals(method)) {
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("message", "Events queued successfully");
                return HttpResponse.ok(res);
            }

            if ("/api/v1/recommendations/feedback".equals(path) && "POST".equals(method)) {
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("message", "Feedback recorded successfully");
                return HttpResponse.ok(res);
            }

            if (path.startsWith("/api/v1/recommendations/home") && "GET".equals(method)) {
                String lang = query.get("language");
                JSONArray trending = getOnlineTrending(lang != null ? lang : "All", 20);
                JSONObject res = new JSONObject();
                res.put("success", true);
                JSONObject data = new JSONObject();
                data.put("trending", trending);
                res.put("data", data);
                return HttpResponse.ok(res);
            }

            if (path.startsWith("/api/v1/recommendations/made-for-you") && "GET".equals(method)) {
                JSONArray recs = dbHelper.getRecommendations(20);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", recs);
                return HttpResponse.ok(res);
            }

            if (path.startsWith("/api/v1/recommendations/discover-weekly") && "GET".equals(method)) {
                JSONArray recs = dbHelper.getRecommendations(20);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", recs);
                return HttpResponse.ok(res);
            }

            if (path.startsWith("/api/v1/recommendations/daily-mix") && "GET".equals(method)) {
                JSONArray recs = dbHelper.getRecommendations(20);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", recs);
                return HttpResponse.ok(res);
            }

            if (path.startsWith("/api/v1/recommendations/release-radar") && "GET".equals(method)) {
                JSONArray recs = dbHelper.getRecommendations(20);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", recs);
                return HttpResponse.ok(res);
            }

            if ("/api/v1/recommendations/profile".equals(path) && "GET".equals(method)) {
                JSONObject res = new JSONObject();
                res.put("success", true);
                JSONObject profile = new JSONObject();
                profile.put("version", 2);
                res.put("data", profile);
                return HttpResponse.ok(res);
            }

            if ("/api/v1/recommendations/profile/refresh".equals(path) && "POST".equals(method)) {
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("message", "Profile refreshed");
                return HttpResponse.ok(res);
            }

            // Online stream route: GET /api/v1/tracks/online/:id/stream
            if (path.startsWith("/api/v1/tracks/online/") && path.endsWith("/stream")) {
                String trackId = path.substring("/api/v1/tracks/online/".length(), path.length() - "/stream".length());
                String tier = query.get("tier");
                String qTitle = query.get("title");
                String qArtist = query.get("artist");
                String streamUrl = resolveStreamUrl(trackId, tier, qTitle, qArtist);
                return HttpResponse.redirect(streamUrl);
            }

            // Online Artist route: GET /api/v1/tracks/online/artist/:id
            if (path.startsWith("/api/v1/tracks/online/artist/") && "GET".equals(method)) {
                String artistId = path.substring("/api/v1/tracks/online/artist/".length());
                JSONObject artObj = getArtistPageDetails(artistId);
                if (artObj != null) {
                    JSONObject res = new JSONObject();
                    res.put("success", true);
                    res.put("data", artObj);
                    return HttpResponse.ok(res);
                } else {
                    return HttpResponse.notFound("Artist not found");
                }
            }

            // Online Album route: GET /api/v1/tracks/online/album/:id
            if (path.startsWith("/api/v1/tracks/online/album/") && "GET".equals(method)) {
                String albumId = path.substring("/api/v1/tracks/online/album/".length());
                JSONObject albObj = getAlbumDetails(albumId);
                if (albObj != null) {
                    JSONObject res = new JSONObject();
                    res.put("success", true);
                    res.put("data", albObj);
                    return HttpResponse.ok(res);
                } else {
                    return HttpResponse.notFound("Album not found");
                }
            }

            if (path.startsWith("/api/v1/tracks/") && !path.contains("/me/")) {
                String sub = path.substring("/api/v1/tracks/".length());
                if (!sub.contains("/")) {
                    String trackId = sub;
                    // GET /api/v1/tracks/:id
                    if ("GET".equals(method)) {
                        JSONObject t = dbHelper.getTrackById(trackId);
                        if (t != null) {
                            JSONObject res = new JSONObject();
                            res.put("success", true);
                            res.put("data", t);
                            return HttpResponse.ok(res);
                        }
                        // Check if online track exists in cache
                        if (trackId.startsWith("saavn_") || trackId.startsWith("itunes_")) {
                            String streamUrl = resolveStreamUrl(trackId);
                            JSONObject ot = new JSONObject();
                            ot.put("id", trackId);
                            ot.put("title", "Online Track");
                            ot.put("artist", "Featured Artist");
                            ot.put("audioUrl", streamUrl);
                            ot.put("isOnline", true);
                            JSONObject res = new JSONObject();
                            res.put("success", true);
                            res.put("data", ot);
                            return HttpResponse.ok(res);
                        }
                        return HttpResponse.notFound("Track not found");
                    }
                } else if (sub.endsWith("/like")) {
                    String trackId = sub.substring(0, sub.indexOf("/like"));
                    if ("POST".equals(method)) {
                        String trackJson = (!body.isEmpty() && !"{ }".equals(body.trim())) ? body : null;
                        boolean ok = dbHelper.setTrackLike(userId, trackId, true, trackJson);
                        JSONObject res = new JSONObject();
                        res.put("success", ok);
                        return HttpResponse.ok(res);
                    } else if ("DELETE".equals(method)) {
                        boolean ok = dbHelper.setTrackLike(userId, trackId, false);
                        JSONObject res = new JSONObject();
                        res.put("success", ok);
                        return HttpResponse.ok(res);
                    }
                } else if (sub.endsWith("/lyrics")) {
                    String trackId = sub.substring(0, sub.indexOf("/lyrics"));
                    // Return 404 so client knows embedded server has no cached lyrics for this track
                    // and falls back immediately to LRCLIB without getting a false empty success
                    return HttpResponse.notFound("Lyrics not cached in embedded server");
                } else if (sub.endsWith("/variants")) {
                    String trackId = sub.substring(0, sub.indexOf("/variants"));
                    JSONArray vArr = new JSONArray();
                    if (trackId.startsWith("saavn_")) {
                        String urlLow = resolveStreamUrl(trackId, "LOW");
                        String urlStd = resolveStreamUrl(trackId, "STANDARD");
                        String urlHigh = resolveStreamUrl(trackId, "HIGH");

                        JSONObject vHigh = new JSONObject();
                        vHigh.put("id", trackId + "_high");
                        vHigh.put("trackId", trackId);
                        vHigh.put("qualityTier", "HIGH");
                        vHigh.put("codec", "AAC");
                        vHigh.put("bitrate", 320);
                        vHigh.put("dataRateBytesPerSec", 40000);
                        vHigh.put("sampleRate", 44100);
                        vHigh.put("channels", 2);
                        vHigh.put("mimeType", "audio/mp4");
                        vHigh.put("isLossless", false);
                        vHigh.put("isGenuineLossless", false);
                        vHigh.put("streamUrl", urlHigh);
                        vArr.put(vHigh);

                        JSONObject vStd = new JSONObject();
                        vStd.put("id", trackId + "_std");
                        vStd.put("trackId", trackId);
                        vStd.put("qualityTier", "STANDARD");
                        vStd.put("codec", "AAC");
                        vStd.put("bitrate", 160);
                        vStd.put("dataRateBytesPerSec", 20000);
                        vStd.put("sampleRate", 44100);
                        vStd.put("channels", 2);
                        vStd.put("mimeType", "audio/mp4");
                        vStd.put("isLossless", false);
                        vStd.put("isGenuineLossless", false);
                        vStd.put("streamUrl", urlStd);
                        vArr.put(vStd);

                        JSONObject vLow = new JSONObject();
                        vLow.put("id", trackId + "_low");
                        vLow.put("trackId", trackId);
                        vLow.put("qualityTier", "LOW");
                        vLow.put("codec", "AAC");
                        vLow.put("bitrate", 90);
                        vLow.put("dataRateBytesPerSec", 11250);
                        vLow.put("sampleRate", 44100);
                        vLow.put("channels", 2);
                        vLow.put("mimeType", "audio/mp4");
                        vLow.put("isLossless", false);
                        vLow.put("isGenuineLossless", false);
                        vLow.put("streamUrl", urlLow);
                        vArr.put(vLow);
                    } else if (trackId.startsWith("itunes_")) {
                        String streamUrl = resolveStreamUrl(trackId, "STANDARD");
                        JSONObject v1 = new JSONObject();
                        v1.put("id", trackId + "_std");
                        v1.put("trackId", trackId);
                        v1.put("qualityTier", "STANDARD");
                        v1.put("codec", "AAC");
                        v1.put("bitrate", 256);
                        v1.put("sampleRate", 44100);
                        v1.put("mimeType", "audio/mp4");
                        v1.put("isLossless", false);
                        v1.put("isGenuineLossless", false);
                        v1.put("streamUrl", streamUrl);
                        vArr.put(v1);
                    } else {
                        JSONObject t = dbHelper.getTrackById(trackId);
                        String codec = t != null ? t.optString("codec", "FLAC") : "FLAC";
                        int bitDepth = t != null ? t.optInt("bitDepth", 24) : 24;
                        int sampleRate = t != null ? t.optInt("sampleRate", 96000) : 96000;
                        boolean isLossless = "FLAC".equalsIgnoreCase(codec) || "ALAC".equalsIgnoreCase(codec) || "WAV".equalsIgnoreCase(codec);
                        JSONObject v1 = new JSONObject();
                        v1.put("id", trackId + "_master");
                        v1.put("trackId", trackId);
                        v1.put("qualityTier", isLossless ? (sampleRate >= 88200 ? "HI_RES_LOSSLESS" : "LOSSLESS") : "HIGH");
                        v1.put("codec", codec);
                        v1.put("bitDepth", bitDepth);
                        v1.put("sampleRate", sampleRate);
                        v1.put("bitrate", isLossless ? 1411 : 320);
                        v1.put("mimeType", isLossless ? "audio/flac" : "audio/mpeg");
                        v1.put("isLossless", isLossless);
                        v1.put("isGenuineLossless", isLossless);
                        v1.put("streamUrl", resolveStreamUrl(trackId, "HI_RES_LOSSLESS"));
                        vArr.put(v1);
                    }
                    JSONObject res = new JSONObject();
                    res.put("success", true);
                    JSONObject d = new JSONObject();
                    d.put("variants", vArr);
                    d.put("selected", vArr.length() > 0 ? vArr.get(0) : null);
                    res.put("data", d);
                    return HttpResponse.ok(res);
                } else if (sub.endsWith("/quality-info")) {
                    String trackId = sub.substring(0, sub.indexOf("/quality-info"));
                    String tier = query.get("tier") != null ? query.get("tier") : "HIGH";
                    JSONObject info = new JSONObject();
                    info.put("trackId", trackId);
                    if (trackId.startsWith("saavn_")) {
                        int bitrate = "STANDARD".equalsIgnoreCase(tier) ? 160 : 320;
                        info.put("codec", "AAC");
                        info.put("container", "M4A");
                        info.put("bitrate", bitrate);
                        info.put("sampleRate", 44100);
                        info.put("channels", 2);
                        info.put("sourceType", "Online Music Stream");
                        info.put("qualityTier", "STANDARD".equalsIgnoreCase(tier) ? "STANDARD" : "HIGH");
                        info.put("isLossless", false);
                        info.put("isGenuineLossless", false);
                        info.put("validationNotes", "Authentic online " + bitrate + " kbps AAC stream.");
                    } else if (trackId.startsWith("itunes_")) {
                        info.put("codec", "AAC");
                        info.put("container", "M4A");
                        info.put("bitrate", 256);
                        info.put("sampleRate", 44100);
                        info.put("channels", 2);
                        info.put("sourceType", "Online Audio Preview");
                        info.put("qualityTier", "STANDARD");
                        info.put("isLossless", false);
                        info.put("isGenuineLossless", false);
                        info.put("validationNotes", "Authentic online 256 kbps AAC stream preview.");
                    } else {
                        JSONObject t = dbHelper.getTrackById(trackId);
                        String codec = t != null ? t.optString("codec", "FLAC") : "FLAC";
                        int bitDepth = t != null ? t.optInt("bitDepth", 24) : 24;
                        int sampleRate = t != null ? t.optInt("sampleRate", 96000) : 96000;
                        boolean isLossless = "FLAC".equalsIgnoreCase(codec) || "ALAC".equalsIgnoreCase(codec) || "WAV".equalsIgnoreCase(codec);
                        info.put("codec", codec);
                        info.put("container", codec);
                        info.put("bitDepth", bitDepth);
                        info.put("sampleRate", sampleRate);
                        info.put("channels", 2);
                        info.put("bitrate", isLossless ? 1411 : 320);
                        info.put("sourceType", "Local Audiophile Vault");
                        info.put("qualityTier", isLossless ? (sampleRate >= 88200 ? "HI_RES_LOSSLESS" : "LOSSLESS") : "HIGH");
                        info.put("isLossless", isLossless);
                        info.put("isGenuineLossless", isLossless);
                        info.put("validationNotes", isLossless ? "Bit-perfect uncompressed PCM / FLAC master." : "Native audio file.");
                    }
                    JSONObject res = new JSONObject();
                    res.put("success", true);
                    res.put("data", info);
                    return HttpResponse.ok(res);
                } else if (sub.endsWith("/quality-report")) {
                    String trackId = sub.substring(0, sub.indexOf("/quality-report"));
                    String tier = query.get("tier") != null ? query.get("tier") : "HIGH";
                    String title = query.get("title") != null ? query.get("title") : "Track";
                    String artist = query.get("artist") != null ? query.get("artist") : "Artist";
                    JSONObject report = new JSONObject();
                    report.put("trackId", trackId);
                    report.put("title", title);
                    report.put("artist", artist);
                    report.put("requestedTier", tier);

                    JSONObject prov = new JSONObject();
                    JSONObject src = new JSONObject();
                    JSONObject play = new JSONObject();
                    JSONObject ver = new JSONObject();
                    JSONObject atmos = new JSONObject();

                    if (trackId.startsWith("saavn_")) {
                        int bitrate = "STANDARD".equalsIgnoreCase(tier) ? 160 : 320;
                        report.put("deliveredTier", "STANDARD".equalsIgnoreCase(tier) ? "STANDARD" : "HIGH");

                        prov.put("id", "jiosaavn");
                        prov.put("displayName", "JioSaavn Pro CDN");
                        prov.put("sourceType", "OFFICIAL_CATALOG");
                        prov.put("authRequirement", "NONE");
                        prov.put("licensingTerms", "Direct high-bitrate streaming license via official audio CDN.");

                        src.put("codec", "AAC");
                        src.put("container", "M4A");
                        src.put("bitrate", bitrate);
                        src.put("bitDepth", JSONObject.NULL);
                        src.put("sampleRate", 44100);
                        src.put("channels", 2);
                        src.put("channelLayout", "Stereo (2.0)");
                        src.put("isLossless", false);
                        src.put("isHiRes", false);
                        src.put("fileSize", JSONObject.NULL);
                        src.put("duration", 210);
                        src.put("provenance", "JioSaavn Music Catalog (" + bitrate + " kbps AAC)");

                        ver.put("status", "FALLBACK_LOSSY");
                        ver.put("notes", "Lossless (FLAC) is not supplied by the online provider for this track. Streamed at authentic " + bitrate + " kbps AAC.");
                    } else if (trackId.startsWith("itunes_")) {
                        report.put("deliveredTier", "STANDARD");
                        prov.put("id", "itunes");
                        prov.put("displayName", "Apple iTunes Music Catalog");
                        prov.put("sourceType", "PUBLIC_PREVIEW");
                        prov.put("authRequirement", "NONE");
                        prov.put("licensingTerms", "Apple iTunes Preview License");

                        src.put("codec", "AAC");
                        src.put("container", "M4A");
                        src.put("bitrate", 256);
                        src.put("bitDepth", JSONObject.NULL);
                        src.put("sampleRate", 44100);
                        src.put("channels", 2);
                        src.put("channelLayout", "Stereo (2.0)");
                        src.put("isLossless", false);
                        src.put("isHiRes", false);
                        src.put("fileSize", JSONObject.NULL);
                        src.put("duration", 180);
                        src.put("provenance", "Apple iTunes Store (256 kbps AAC)");

                        ver.put("status", "FALLBACK_LOSSY");
                        ver.put("notes", "Apple iTunes preview stream at 256 kbps AAC.");
                    } else {
                        JSONObject t = dbHelper.getTrackById(trackId);
                        String codec = t != null ? t.optString("codec", "FLAC") : "FLAC";
                        int bitDepth = t != null ? t.optInt("bitDepth", 24) : 24;
                        int sampleRate = t != null ? t.optInt("sampleRate", 96000) : 96000;
                        boolean isLossless = "FLAC".equalsIgnoreCase(codec) || "ALAC".equalsIgnoreCase(codec) || "WAV".equalsIgnoreCase(codec);
                        boolean isHiRes = isLossless && (sampleRate >= 88200 || bitDepth >= 24);
                        report.put("deliveredTier", isHiRes ? "HI_RES_LOSSLESS" : isLossless ? "LOSSLESS" : "HIGH");

                        prov.put("id", "local");
                        prov.put("displayName", "Local Audio Master (Device Vault)");
                        prov.put("sourceType", "LOCAL_VAULT");
                        prov.put("authRequirement", "NONE");
                        prov.put("licensingTerms", "User owned local audio master.");

                        src.put("codec", codec);
                        src.put("container", codec);
                        src.put("bitrate", isLossless ? 1411 : 320);
                        src.put("bitDepth", isLossless ? bitDepth : JSONObject.NULL);
                        src.put("sampleRate", sampleRate);
                        src.put("channels", 2);
                        src.put("channelLayout", "Stereo (2.0)");
                        src.put("isLossless", isLossless);
                        src.put("isHiRes", isHiRes);
                        src.put("fileSize", JSONObject.NULL);
                        src.put("duration", 240);
                        src.put("provenance", "Local file on device");

                        ver.put("status", isLossless ? "VERIFIED" : "FALLBACK_LOSSY");
                        ver.put("notes", isLossless ? "Bit-perfect uncompressed PCM / FLAC master." : "Native audio file.");
                    }

                    play.put("audioContextSampleRate", 48000);
                    play.put("outputSampleRate", 48000);
                    play.put("bitPerfectBypass", false);
                    play.put("dspActive", false);
                    play.put("osMixerNote", "Decoded via AndroidX Media3 ExoPlayer.");

                    atmos.put("isDolbyAtmos", false);
                    atmos.put("status", "NOT_ATMOS");
                    atmos.put("badgeVisible", false);
                    atmos.put("reason", "Track master is 2-channel stereo.");
                    atmos.put("spatialRenderingMode", "STEREO_PASSTHROUGH");

                    report.put("provider", prov);
                    report.put("source", src);
                    report.put("playback", play);
                    report.put("verification", ver);
                    report.put("dolbyAtmos", atmos);

                    JSONObject res = new JSONObject();
                    res.put("success", true);
                    res.put("data", report);
                    return HttpResponse.ok(res);
                } else if (sub.endsWith("/stream")) {
                    String trackId = sub.substring(0, sub.indexOf("/stream"));
                    String tier = query.get("tier");
                    String streamUrl = resolveStreamUrl(trackId, tier);
                    return HttpResponse.redirect(streamUrl);
                } else if (sub.endsWith("/stream-token")) {
                    String trackId = sub.substring(0, sub.indexOf("/stream-token"));
                    String tier = query.get("tier");
                    String streamUrl = resolveStreamUrl(trackId, tier);
                    JSONObject d = new JSONObject();
                    d.put("token", "android-local-token-" + System.currentTimeMillis());
                    d.put("expiresAt", System.currentTimeMillis() + 86400000L);
                    d.put("streamUrl", streamUrl);
                    JSONObject res = new JSONObject();
                    res.put("success", true);
                    res.put("data", d);
                    return HttpResponse.ok(res);
                } else if (sub.endsWith("/audio-profile")) {
                    String trackId = sub.substring(0, sub.indexOf("/audio-profile"));
                    JSONObject p = new JSONObject();
                    p.put("trackId", trackId);
                    p.put("bpm", 120);
                    p.put("key", "C Major");
                    p.put("lufs", -14.0);
                    p.put("dynamicRange", 10.0);
                    JSONObject res = new JSONObject();
                    res.put("success", true);
                    res.put("data", p);
                    return HttpResponse.ok(res);
                }
            }

            // Liked Track IDs: GET /api/v1/tracks/me/likes
            if ("/api/v1/tracks/me/likes".equals(path) && "GET".equals(method)) {
                JSONArray likes = dbHelper.getLikedTrackIds(userId);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", likes);
                return HttpResponse.ok(res);
            }

            // Liked Track Objects: GET /api/v1/tracks/me/liked-songs or /api/v1/tracks/me/liked-tracks
            if (("/api/v1/tracks/me/liked-songs".equals(path) || "/api/v1/tracks/me/liked-tracks".equals(path)) && "GET".equals(method)) {
                JSONArray likes = dbHelper.getLikedTracks(userId);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", likes);
                return HttpResponse.ok(res);
            }

            // Fallback direct track like route: POST/DELETE /api/v1/tracks/:id/like
            if (path.startsWith("/api/v1/tracks/") && path.endsWith("/like") && !path.contains("/online/")) {
                String trackId = path.substring("/api/v1/tracks/".length(), path.length() - "/like".length());
                if ("POST".equals(method)) {
                    String trackJson = (!body.isEmpty() && !"{ }".equals(body.trim())) ? body : null;
                    boolean ok = dbHelper.setTrackLike(userId, trackId, true, trackJson);
                    JSONObject res = new JSONObject();
                    res.put("success", ok);
                    return HttpResponse.ok(res);
                } else if ("DELETE".equals(method)) {
                    boolean ok = dbHelper.setTrackLike(userId, trackId, false);
                    JSONObject res = new JSONObject();
                    res.put("success", ok);
                    return HttpResponse.ok(res);
                }
            }

            // --- BULLETPROOF SQLITE DOWNLOADS MANIFEST ---
            if ("/api/v1/downloads".equals(path) && "GET".equals(method)) {
                JSONArray downloads = dbHelper.getDownloads(userId);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", downloads);
                return HttpResponse.ok(res);
            }

            if ("/api/v1/downloads".equals(path) && "POST".equals(method)) {
                JSONObject req = new JSONObject(body.isEmpty() ? "{}" : body);
                String trackId = req.optString("trackId", "");
                String localPath = req.optString("localPath", "");
                long fileSizeBytes = req.optLong("fileSizeBytes", 0);
                String codec = req.optString("codec", "AAC");
                int bitrate = req.optInt("bitrate", 320);
                String qualityTier = req.optString("qualityTier", "HIGH");
                JSONObject trackObj = req.optJSONObject("track");
                String trackJson = trackObj != null ? trackObj.toString() : req.optString("trackJson", "");
                boolean ok = dbHelper.saveDownloadRecord(userId, trackId, localPath, fileSizeBytes, codec, bitrate, qualityTier, trackJson);
                JSONObject res = new JSONObject();
                res.put("success", ok);
                return HttpResponse.ok(res);
            }

            if (path.startsWith("/api/v1/downloads/") && "DELETE".equals(method)) {
                String trackId = path.substring("/api/v1/downloads/".length());
                boolean ok = dbHelper.deleteDownloadRecord(userId, trackId);
                JSONObject res = new JSONObject();
                res.put("success", ok);
                return HttpResponse.ok(res);
            }

            // --- SEAMLESS GUEST MIGRATION ---
            if ("/api/v1/users/migrate-guest".equals(path) && "POST".equals(method)) {
                JSONObject req = new JSONObject(body.isEmpty() ? "{}" : body);
                String fromUserId = req.optString("fromUserId", "");
                String toUserId = req.optString("toUserId", "");
                boolean ok = dbHelper.migrateUserData(fromUserId, toUserId);
                JSONObject res = new JSONObject();
                res.put("success", ok);
                return HttpResponse.ok(res);
            }

            // Listening History & Analytics: GET / POST /api/v1/tracks/me/history or /api/v1/analytics/listen or /api/v1/analytics/recent
            if ("/api/v1/tracks/me/history".equals(path) || "/api/v1/analytics/recent".equals(path) || "/api/v1/analytics/listen".equals(path)) {
                if ("GET".equals(method)) {
                    int limit = 20;
                    if (query.get("limit") != null) {
                        try { limit = Integer.parseInt(query.get("limit")); } catch (Exception ignored) {}
                    }
                    JSONArray history = dbHelper.getRecentlyPlayed(userId, limit);
                    JSONObject res = new JSONObject();
                    res.put("success", true);
                    res.put("data", history);
                    return HttpResponse.ok(res);
                } else if ("POST".equals(method)) {
                    JSONObject req = new JSONObject(body.isEmpty() ? "{}" : body);
                    String trackId = req.optString("trackId", "");
                    if (!trackId.isEmpty() && !trackId.startsWith("track-sample-")) {
                        String title = req.optString("title", "");
                        if (!title.isEmpty()) {
                            dbHelper.upsertTrack(
                                trackId,
                                title,
                                req.optString("artist", "Unknown Artist"),
                                req.optString("album", ""),
                                req.optInt("duration", 0),
                                req.optString("genre", ""),
                                req.optString("artworkUrl", req.optString("artwork", "")),
                                req.optString("audioUrl", req.optString("audioFileUrl", "")),
                                req.optBoolean("isLossless", false) ? 1 : 0,
                                req.optString("qualityTier", "STANDARD")
                            );
                        }
                        boolean ok = dbHelper.recordListeningHistory("guest-user-aura", trackId);
                        JSONObject res = new JSONObject();
                        res.put("success", ok);
                        return HttpResponse.ok(res);
                    }
                    JSONObject res = new JSONObject();
                    res.put("success", false);
                    return HttpResponse.ok(res);
                }
            }

            if ("/api/v1/analytics/insights".equals(path) && "GET".equals(method)) {
                JSONArray history = dbHelper.getRecentlyPlayed("guest-user-aura", 50);
                JSONObject insights = new JSONObject();
                insights.put("totalMinutes", Math.round(history.length() * 3.5));
                insights.put("topTracks", new JSONArray());
                insights.put("topGenres", new JSONArray());
                insights.put("dailyActivity", new JSONArray());
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", insights);
                return HttpResponse.ok(res);
            }

            // --- ALBUMS ---
            if ("/api/v1/albums".equals(path) && "GET".equals(method)) {
                JSONArray albums = dbHelper.getAllAlbums();
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", albums);
                return HttpResponse.ok(res);
            }

            if (path.startsWith("/api/v1/albums/") && "GET".equals(method)) {
                String albumName = URLDecoder.decode(path.substring("/api/v1/albums/".length()), "UTF-8");
                JSONArray tracks = dbHelper.getAlbumTracks(albumName);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", tracks);
                return HttpResponse.ok(res);
            }

            // --- ARTISTS ---
            if ("/api/v1/artists".equals(path) && "GET".equals(method)) {
                JSONArray artists = dbHelper.getAllArtists();
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", artists);
                return HttpResponse.ok(res);
            }

            if (path.startsWith("/api/v1/artists/") && "GET".equals(method)) {
                String artistName = URLDecoder.decode(path.substring("/api/v1/artists/".length()), "UTF-8");
                JSONArray tracks = dbHelper.getArtistTracks(artistName);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", tracks);
                return HttpResponse.ok(res);
            }

            // --- RECOMMENDATIONS ---
            if ("/api/v1/recommendations".equals(path) && "GET".equals(method)) {
                int limit = 15;
                if (query.get("limit") != null) {
                    try { limit = Integer.parseInt(query.get("limit")); } catch (Exception ignored) {}
                }
                JSONArray recs = dbHelper.getRecommendations(limit);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", recs);
                return HttpResponse.ok(res);
            }

            // --- SEARCH ---
            if ("/api/v1/search".equals(path) && "GET".equals(method)) {
                String q = query.get("q");
                JSONObject searchResult = dbHelper.searchAll(q);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", searchResult);
                return HttpResponse.ok(res);
            }

            // --- PLAYLISTS ---
            if ("/api/v1/playlists/import/inspect".equals(path) && "POST".equals(method)) {
                JSONObject req = new JSONObject(body.isEmpty() ? "{}" : body);
                String importUrl = req.optString("url", "").trim();
                String platform = req.optString("platform", "").trim().toLowerCase();
                JSONObject result = inspectExternalPlaylist(importUrl, platform);
                Log.i(TAG, "inspectExternalPlaylist done success=" + result.optBoolean("success", false) + " totalTracks=" + result.optInt("totalTracks", 0) + " err=" + result.optString("error", ""));
                return HttpResponse.ok(result);
            }

            if ("/api/v1/playlists".equals(path)) {
                if ("GET".equals(method)) {
                    JSONArray playlists = dbHelper.getAllPlaylists();
                    JSONObject res = new JSONObject();
                    res.put("success", true);
                    res.put("data", playlists);
                    return HttpResponse.ok(res);
                } else if ("POST".equals(method)) {
                    JSONObject req = new JSONObject(body.isEmpty() ? "{}" : body);
                    String title = req.optString("title", "New Playlist");
                    String desc = req.optString("description", "");
                    String coverUrl = req.optString("coverUrl", "");
                    JSONArray trackIds = req.optJSONArray("trackIds");
                    JSONArray tracks = req.optJSONArray("tracks");
                    if (tracks != null && tracks.length() > 0) {
                        dbHelper.upsertTracksBatch(tracks);
                    }
                    JSONObject p = dbHelper.createPlaylist(title, desc, coverUrl, userId, trackIds);
                    if (p != null && tracks != null) {
                        p.put("tracks", tracks);
                    }
                    JSONObject res = new JSONObject();
                    res.put("success", p != null);
                    res.put("data", p);
                    return HttpResponse.ok(res);
                }
            }

            if (path.startsWith("/api/v1/playlists/")) {
                String sub = path.substring("/api/v1/playlists/".length());
                if (!sub.contains("/")) {
                    String playlistId = sub;
                    if ("DELETE".equals(method)) {
                        boolean ok = dbHelper.deletePlaylist(playlistId);
                        JSONObject res = new JSONObject();
                        res.put("success", ok);
                        return HttpResponse.ok(res);
                    }
                } else if (sub.contains("/tracks")) {
                    int tIdx = sub.indexOf("/tracks");
                    String playlistId = sub.substring(0, tIdx);
                    String remaining = sub.substring(tIdx + "/tracks".length());
                    if (remaining.isEmpty() && "POST".equals(method)) {
                        JSONObject req = new JSONObject(body.isEmpty() ? "{}" : body);
                        String trackId = req.optString("trackId", "");
                        boolean ok = dbHelper.addTrackToPlaylist(playlistId, trackId);
                        JSONObject res = new JSONObject();
                        res.put("success", ok);
                        return HttpResponse.ok(res);
                    } else if (remaining.startsWith("/") && "DELETE".equals(method)) {
                        String trackId = remaining.substring(1);
                        boolean ok = dbHelper.removeTrackFromPlaylist(playlistId, trackId);
                        JSONObject res = new JSONObject();
                        res.put("success", ok);
                        return HttpResponse.ok(res);
                    }
                }
            }

            // --- EQ PRESETS ---
            if ("/api/v1/settings/eq-presets".equals(path)) {
                if ("GET".equals(method)) {
                    JSONObject presets = dbHelper.getEQPresets();
                    JSONObject res = new JSONObject();
                    res.put("success", true);
                    res.put("data", presets);
                    return HttpResponse.ok(res);
                } else if ("POST".equals(method)) {
                    JSONObject req = new JSONObject(body.isEmpty() ? "{}" : body);
                    String name = req.optString("name", "Custom Preset");
                    JSONArray bands = req.optJSONArray("bands");
                    String bandsStr = bands != null ? bands.toString() : "[0,0,0,0,0,0,0,0,0,0]";
                    double bass = req.optDouble("bassBoost", 0.0);
                    double treble = req.optDouble("treble", 0.0);
                    double pan = req.optDouble("stereoPan", 0.0);
                    double rev = req.optDouble("reverbLevel", 0.0);
                    JSONObject p = dbHelper.saveUserEQPreset(name, bandsStr, bass, treble, pan, rev);
                    JSONObject res = new JSONObject();
                    res.put("success", p != null);
                    res.put("data", p);
                    return HttpResponse.ok(res);
                }
            }

            if (path.startsWith("/api/v1/settings/eq-presets/") && "DELETE".equals(method)) {
                String id = path.substring("/api/v1/settings/eq-presets/".length());
                boolean ok = dbHelper.deleteEQPreset(id);
                JSONObject res = new JSONObject();
                res.put("success", ok);
                return HttpResponse.ok(res);
            }

            // --- DEVICES ---
            if ("/api/v1/devices".equals(path) && "GET".equals(method)) {
                JSONArray devArr = new JSONArray();
                JSONObject dev = new JSONObject();
                dev.put("id", "android-embedded-device");
                dev.put("name", "AURA Android Device");
                dev.put("platform", "android");
                dev.put("isCurrent", true);
                dev.put("lastSeenAt", String.valueOf(System.currentTimeMillis()));
                devArr.put(dev);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", devArr);
                return HttpResponse.ok(res);
            }

            if ("/api/v1/devices/register".equals(path) && "POST".equals(method)) {
                JSONObject dev = new JSONObject();
                dev.put("id", "android-embedded-device");
                dev.put("name", "AURA Android Device");
                dev.put("platform", "android");
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", dev);
                return HttpResponse.ok(res);
            }

            if ("/api/v1/devices/state".equals(path)) {
                JSONObject res = new JSONObject();
                res.put("success", true);
                JSONObject s = new JSONObject();
                s.put("isPlaying", false);
                s.put("positionSec", 0);
                res.put("data", s);
                return HttpResponse.ok(res);
            }

            // --- AUTH ---
            if (("/api/v1/auth/active-desktop-session".equals(path) || "/api/v1/auth/me".equals(path)) && "GET".equals(method)) {
                JSONObject user = dbHelper.getActiveUser();
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", user);
                return HttpResponse.ok(res);
            }

            if ("/api/v1/auth/login".equals(path) || "/api/v1/auth/register".equals(path)) {
                JSONObject user = dbHelper.getActiveUser();
                JSONObject res = new JSONObject();
                res.put("success", true);
                JSONObject data = new JSONObject();
                data.put("user", user);
                data.put("accessToken", "android-local-token-" + System.currentTimeMillis());
                res.put("data", data);
                return HttpResponse.ok(res);
            }

            if ("/api/v1/auth/google".equals(path) && "POST".equals(method)) {
                JSONObject user = dbHelper.getActiveUser();
                JSONObject res = new JSONObject();
                res.put("success", true);
                JSONObject data = new JSONObject();
                data.put("user", user);
                data.put("accessToken", "android-local-token-" + System.currentTimeMillis());
                res.put("data", data);
                return HttpResponse.ok(res);
            }

            // Default fallback
            return HttpResponse.notFound("Endpoint " + path + " not found on embedded Android backend.");
        } catch (Exception e) {
            try {
                JSONObject err = new JSONObject();
                err.put("success", false);
                JSONObject detail = new JSONObject();
                detail.put("code", "INTERNAL_SERVER_ERROR");
                detail.put("message", e.getMessage());
                err.put("error", detail);
                return HttpResponse.json(500, "Internal Server Error", err);
            } catch (Exception ignored) {
                return new HttpResponse(500, "Internal Error", "text/plain", "Server Error");
            }
        }
    }

    private void sendResponse(OutputStream os, HttpResponse response) throws Exception {
        sendResponse(os, response, null);
    }

    private void sendResponse(OutputStream os, HttpResponse response, String origin) throws Exception {
        byte[] bytes = response.body.getBytes(StandardCharsets.UTF_8);
        StringBuilder header = new StringBuilder();
        header.append("HTTP/1.1 ").append(response.statusCode).append(" ").append(response.statusText).append("\r\n");
        header.append("Content-Type: ").append(response.contentType).append("\r\n");
        header.append("Content-Length: ").append(bytes.length).append("\r\n");
        if (origin != null && isAllowedOrigin(origin)) {
            header.append("Access-Control-Allow-Origin: ").append(origin).append("\r\n");
            header.append("Vary: Origin\r\n");
            header.append("Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS\r\n");
            header.append("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With, Range, X-Aura-Loopback-Token, X-Aura-User-Id, X-User-Id\r\n");
            header.append("Access-Control-Allow-Private-Network: true\r\n");
            header.append("Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length, X-Audio-Codec, X-Audio-Quality-Tier, X-Audio-Bit-Depth, X-Audio-Lossless, X-Audio-Sample-Rate, X-Audio-Channels, X-Audio-Bitrate, X-Audio-Container\r\n");
        }
        for (Map.Entry<String, String> entry : response.headers.entrySet()) {
            header.append(entry.getKey()).append(": ").append(entry.getValue()).append("\r\n");
        }
        header.append("Connection: close\r\n\r\n");
        os.write(header.toString().getBytes(StandardCharsets.UTF_8));
        if (bytes.length > 0) {
            os.write(bytes);
        }
        os.flush();
    }

    private void sendResponse(OutputStream os, int code, String text, String contentType, String body) throws Exception {
        HttpResponse resp = new HttpResponse(code, text, contentType, body);
        sendResponse(os, resp, null);
    }

    // =========================================================================
    // ONLINE MUSIC PROVIDER INTEGRATION (JIOSAAVN & ITUNES)
    // =========================================================================

    public static String decryptSaavnMediaUrl(String encryptedUrl) {
        return decryptSaavnMediaUrl(encryptedUrl, "HIGH");
    }

    public static String decryptSaavnMediaUrl(String encryptedUrl, String tier) {
        if (encryptedUrl == null || encryptedUrl.isEmpty()) return null;
        try {
            Cipher cipher = Cipher.getInstance("DES/ECB/PKCS5Padding");
            cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(SAAVN_DES_KEY, "DES"));
            byte[] decoded = Base64.decode(encryptedUrl, Base64.DEFAULT);
            byte[] decrypted = cipher.doFinal(decoded);
            String url = new String(decrypted, StandardCharsets.UTF_8);
            if (url.startsWith("http")) {
                String targetSuffix = "_320.mp4";
                if ("LOW".equalsIgnoreCase(tier)) {
                    targetSuffix = "_96.mp4";
                } else if ("STANDARD".equalsIgnoreCase(tier)) {
                    targetSuffix = "_160.mp4";
                }
                return url.replace("_96.mp4", targetSuffix).replace("_160.mp4", targetSuffix).replace("_320.mp4", targetSuffix);
            }
        } catch (Exception e) {
            Log.w(TAG, "DES decrypt error: " + e.getMessage());
        }
        return null;
    }

    private static String httpGet(String urlStr, int timeoutMs) {
        return httpGet(urlStr, timeoutMs, 0);
    }

    private static String resolveRedirectUrl(String urlStr, int maxHops) {
        if (urlStr == null || urlStr.isEmpty() || maxHops <= 0) return urlStr;
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(5000);
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
            conn.connect();
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM || code == HttpURLConnection.HTTP_MOVED_TEMP || code == 307 || code == 308) {
                String loc = conn.getHeaderField("Location");
                if (loc != null && !loc.isEmpty()) {
                    if (loc.startsWith("/")) {
                        try {
                            loc = new URL(url, loc).toString();
                        } catch (Exception ignored) {}
                    }
                    return resolveRedirectUrl(loc, maxHops - 1);
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "resolveRedirectUrl error: " + e.getMessage());
        } finally {
            if (conn != null) {
                try { conn.disconnect(); } catch (Exception ignored) {}
            }
        }
        return urlStr;
    }

    private static String httpGet(String urlStr, int timeoutMs, int hopCount) {
        return httpGetWithUserAgent(urlStr, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", timeoutMs, hopCount);
    }

    private static String httpGetWithUserAgent(String urlStr, String userAgent, int timeoutMs) {
        return httpGetWithUserAgent(urlStr, userAgent, timeoutMs, 0);
    }

    private static String httpGetWithUserAgent(String urlStr, String userAgent, int timeoutMs, int hopCount) {
        if (hopCount > 5) return null;
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setRequestProperty("User-Agent", userAgent);
            conn.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
            conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9");
            if (urlStr.contains("youtube.com") || urlStr.contains("youtu.be")) {
                conn.setRequestProperty("Cookie", "SOCS=CAESEwgDEgk2OTQ0MzgxNDMaAmVuIAEaBgiA_LyaBg; CONSENT=YES+cb");
            }
            if (urlStr.contains("jiosaavn.com") || urlStr.contains("saavn.me")) {
                conn.setRequestProperty("Cookie", "L=telugu,hindi,tamil,english;");
            }
            conn.setInstanceFollowRedirects(true);
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM || code == HttpURLConnection.HTTP_MOVED_TEMP || code == 307 || code == 308) {
                String loc = conn.getHeaderField("Location");
                if (loc != null && !loc.isEmpty()) {
                    if (loc.startsWith("/")) {
                        try {
                            loc = new URL(url, loc).toString();
                        } catch (Exception ignored) {}
                    }
                    return httpGet(loc, timeoutMs, hopCount + 1);
                }
            }
            if (code >= 400) {
                Log.w(TAG, "httpGet HTTP " + code + " for " + urlStr);
            }
            if (code >= 200 && code < 300) {
                InputStream is = conn.getInputStream();
                String enc = conn.getHeaderField("Content-Encoding");
                if ("gzip".equalsIgnoreCase(enc) || (enc != null && enc.contains("gzip"))) {
                    is = new java.util.zip.GZIPInputStream(is);
                } else if ("deflate".equalsIgnoreCase(enc) || (enc != null && enc.contains("deflate"))) {
                    is = new java.util.zip.InflaterInputStream(is);
                }
                BufferedReader in = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = in.readLine()) != null) {
                    sb.append(line);
                }
                in.close();
                return sb.toString();
            }
        } catch (Exception e) {
            Log.w(TAG, "httpGet failed for " + urlStr + ": " + e.getMessage());
        } finally {
            if (conn != null) {
                try { conn.disconnect(); } catch (Exception ignored) {}
            }
        }
        return null;
    }

    private static String httpPostJson(String urlStr, String jsonBody, String originHeader, int timeoutMs) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
            conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9");
            if (originHeader != null && !originHeader.isEmpty()) {
                conn.setRequestProperty("Origin", originHeader);
            }
            byte[] bytes = jsonBody.getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bytes);
                os.flush();
            }
            int code = conn.getResponseCode();
            if (code >= 400) {
                Log.w(TAG, "httpGet HTTP " + code + " for " + urlStr);
            }
            if (code >= 200 && code < 300) {
                InputStream is = conn.getInputStream();
                String enc = conn.getHeaderField("Content-Encoding");
                if ("gzip".equalsIgnoreCase(enc) || (enc != null && enc.contains("gzip"))) {
                    is = new java.util.zip.GZIPInputStream(is);
                }
                BufferedReader in = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = in.readLine()) != null) {
                    sb.append(line);
                }
                in.close();
                return sb.toString();
            }
        } catch (Exception e) {
            Log.w(TAG, "httpPostJson failed for " + urlStr + ": " + e.getMessage());
        } finally {
            if (conn != null) {
                try { conn.disconnect(); } catch (Exception ignored) {}
            }
        }
        return null;
    }

    private JSONObject findSpotifyEntityRecursive(Object obj) {
        if (obj == null) return null;
        if (obj instanceof JSONObject) {
            JSONObject j = (JSONObject) obj;
            if (j.has("trackList") && j.optJSONArray("trackList") != null && j.optJSONArray("trackList").length() > 0) {
                return j;
            }
            java.util.Iterator<String> keys = j.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                JSONObject found = findSpotifyEntityRecursive(j.opt(k));
                if (found != null) return found;
            }
            if (j.has("trackList") || (j.has("type") && ("playlist".equals(j.optString("type")) || "album".equals(j.optString("type")) || "track".equals(j.optString("type"))))) {
                return j;
            }
        } else if (obj instanceof JSONArray) {
            JSONArray arr = (JSONArray) obj;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject found = findSpotifyEntityRecursive(arr.opt(i));
                if (found != null) return found;
            }
        }
        return null;
    }

    /** Extract content attributes from HTML meta tags regardless of attribute order. */
    private static List<String> extractMetaContents(String html, String metaKey) {
        List<String> out = new ArrayList<>();
        if (html == null || html.isEmpty()) return out;
        String qKey = java.util.regex.Pattern.quote(metaKey);
        java.util.regex.Matcher tagM = java.util.regex.Pattern.compile(
            "<meta\\b[^>]*?(?:property|name)=[\"']" + qKey + "[\"'][^>]*>",
            java.util.regex.Pattern.CASE_INSENSITIVE
        ).matcher(html);
        java.util.regex.Pattern contentP = java.util.regex.Pattern.compile(
            "content=[\"']([^\"']*)[\"']",
            java.util.regex.Pattern.CASE_INSENSITIVE
        );
        while (tagM.find()) {
            java.util.regex.Matcher cM = contentP.matcher(tagM.group(0));
            if (cM.find()) {
                out.add(unescapeHtml(cM.group(1)));
            }
        }
        return out;
    }

    private static String extractFirstMetaContent(String html, String metaKey) {
        List<String> vals = extractMetaContents(html, metaKey);
        return vals.isEmpty() ? "" : vals.get(0);
    }

    private JSONObject inspectExternalPlaylist(String rawInput, String platform) {
        JSONObject result = new JSONObject();
        try {
            if (rawInput == null || rawInput.trim().isEmpty()) {
                result.put("success", false);
                result.put("error", "Empty input");
                return result;
            }

            String input = rawInput.trim();
            String url = null;
            // Extract URL if surrounded by extra text (e.g. from mobile share sheets), preserving commas/symbols in tokens
            java.util.regex.Pattern urlPattern = java.util.regex.Pattern.compile("https?://[^\\s\"'<>]+");
            java.util.regex.Matcher urlMatcher = urlPattern.matcher(input);
            if (urlMatcher.find()) {
                url = urlMatcher.group(0).replaceAll("[,.;!?)\\]]+$", "");
            }

            // Platform detection
            if (platform == null || platform.isEmpty() || "unknown".equals(platform) || "text".equals(platform)) {
                String checkTarget = url != null ? url : input;
                String lower = checkTarget.toLowerCase();
                if (lower.contains("spotify.com") || lower.contains("spotify.link") || lower.contains("spotify:")) {
                    platform = "spotify";
                } else if (lower.contains("youtube.com") || lower.contains("youtu.be")) {
                    platform = "youtube";
                } else if (lower.contains("jiosaavn.com") || lower.contains("saavn.com") || lower.contains("saavn.me")) {
                    platform = "jiosaavn";
                } else if (lower.contains("music.apple.com") || lower.contains("itunes.apple.com")) {
                    platform = "apple";
                } else {
                    platform = "text";
                }
            }

            Log.i(TAG, "inspectExternalPlaylist start platform=" + platform + " url=" + (url != null ? url : "<text len=" + input.length() + ">"));
            result.put("platform", platform);

            // --- 1. SPOTIFY ---
            if ("spotify".equals(platform) && (url != null || input.toLowerCase().contains("spotify:"))) {
                String entityId = "";
                String entityType = "playlist";
                java.util.regex.Pattern p = java.util.regex.Pattern.compile("(?:playlist|album|track)[/:]([a-zA-Z0-9]+)");
                java.util.regex.Matcher m = p.matcher(url != null ? url : input);
                if (m.find()) {
                    entityId = m.group(1);
                    String targetStr = url != null ? url : input;
                    if (targetStr.contains("album")) entityType = "album";
                    else if (targetStr.contains("track")) entityType = "track";
                }

                // Only resolve HTTP redirects when ID is not yet in URL (e.g. spotify.link shortlinks)
                if (entityId.isEmpty() && url != null) {
                    url = resolveRedirectUrl(url, 5);
                    m = p.matcher(url);
                    if (m.find()) {
                        entityId = m.group(1);
                        if (url.contains("album")) entityType = "album";
                        else if (url.contains("track")) entityType = "track";
                    }
                }

                // Fallback for spotify.link HTML intermediate redirect page
                if (entityId.isEmpty() && url != null && url.contains("http")) {
                    String linkHtml = httpGet(url, 6000);
                    if (linkHtml != null) {
                        java.util.regex.Matcher hm = p.matcher(linkHtml);
                        if (hm.find()) {
                            entityId = hm.group(1);
                            String matchedSeg = hm.group(0);
                            if (matchedSeg.contains("album")) entityType = "album";
                            else if (matchedSeg.contains("track")) entityType = "track";
                        }
                    }
                }

                if (!entityId.isEmpty()) {
                    String embedUrl = "https://open.spotify.com/embed/" + entityType + "/" + entityId;
                    String html = httpGet(embedUrl, 9000);
                    if (html != null && html.contains("__NEXT_DATA__")) {
                        int markerIdx = html.indexOf("__NEXT_DATA__");
                        int start = html.indexOf(">", markerIdx) + 1;
                        int end = html.indexOf("</script>", start);
                        if (start > 0 && end > start) {
                            String jsonStr = html.substring(start, end);
                            JSONObject nextData = new JSONObject(jsonStr);
                            JSONObject entity = null;
                            try {
                                entity = nextData.optJSONObject("props")
                                        .optJSONObject("pageProps")
                                        .optJSONObject("state")
                                        .optJSONObject("data")
                                        .optJSONObject("entity");
                            } catch (Exception ignored) {}

                            if (entity == null) {
                                entity = findSpotifyEntityRecursive(nextData);
                            }

                            if (entity != null) {
                                String title = entity.optString("name", entity.optString("title", "Imported Spotify Playlist"));
                                String coverUrl = "";
                                JSONObject coverArt = entity.optJSONObject("coverArt");
                                if (coverArt != null) {
                                    JSONArray sources = coverArt.optJSONArray("sources");
                                    if (sources != null && sources.length() > 0) {
                                        coverUrl = sources.getJSONObject(0).optString("url", "");
                                    }
                                }
                                if (coverUrl.isEmpty()) {
                                    JSONObject vis = entity.optJSONObject("visualIdentity");
                                    if (vis != null) {
                                        JSONArray img = vis.optJSONArray("image");
                                        if (img != null && img.length() > 0) {
                                            coverUrl = img.getJSONObject(0).optString("url", "");
                                        }
                                    }
                                }

                                JSONArray trackList = entity.optJSONArray("trackList");
                                JSONArray outTracks = new JSONArray();
                                if (trackList != null && trackList.length() > 0) {
                                    for (int i = 0; i < trackList.length(); i++) {
                                        JSONObject tr = trackList.getJSONObject(i);
                                        JSONObject item = new JSONObject();
                                        item.put("title", tr.optString("title", tr.optString("name", "")));
                                        String artist = tr.optString("subtitle", "");
                                        if (artist.isEmpty() && tr.has("artists")) {
                                            JSONArray artArr = tr.optJSONArray("artists");
                                            if (artArr != null) {
                                                StringBuilder sbArt = new StringBuilder();
                                                for (int a = 0; a < artArr.length(); a++) {
                                                    JSONObject aObj = artArr.optJSONObject(a);
                                                    if (aObj != null) {
                                                        if (sbArt.length() > 0) sbArt.append(", ");
                                                        sbArt.append(aObj.optString("name", ""));
                                                    }
                                                }
                                                artist = sbArt.toString();
                                            }
                                        }
                                        item.put("artist", artist);
                                        item.put("duration", tr.optLong("duration", 0) / 1000);
                                        item.put("artwork", coverUrl);
                                        item.put("sourceId", tr.optString("uri", ""));
                                        outTracks.put(item);
                                    }
                                } else if ("track".equals(entityType) || "track".equals(entity.optString("type", ""))) {
                                    // Single track
                                    JSONObject item = new JSONObject();
                                    item.put("title", title);
                                    String artist = entity.optString("subtitle", "");
                                    if (artist.isEmpty() && entity.has("artists")) {
                                        JSONArray artArr = entity.optJSONArray("artists");
                                        if (artArr != null) {
                                            StringBuilder sbArt = new StringBuilder();
                                            for (int a = 0; a < artArr.length(); a++) {
                                                JSONObject aObj = artArr.optJSONObject(a);
                                                if (aObj != null) {
                                                    if (sbArt.length() > 0) sbArt.append(", ");
                                                    sbArt.append(aObj.optString("name", ""));
                                                }
                                            }
                                            artist = sbArt.toString();
                                        }
                                    }
                                    item.put("artist", artist);
                                    item.put("duration", entity.optLong("duration", 0) / 1000);
                                    item.put("artwork", coverUrl);
                                    item.put("sourceId", entity.optString("uri", ""));
                                    outTracks.put(item);
                                }

                                if (outTracks.length() > 0) {
                                    result.put("success", true);
                                    result.put("title", title);
                                    result.put("coverUrl", coverUrl);
                                    result.put("totalTracks", outTracks.length());
                                    result.put("tracks", outTracks);
                                    return result;
                                }
                            }
                        }
                    }

                    // Secondary fallback: Fetch Spotify crawler OpenGraph music:song meta tags (works for playlists & albums)
                    if (!"track".equals(entityType)) {
                        try {
                            String pageUrl = "https://open.spotify.com/" + entityType + "/" + entityId;
                            String botHtml = httpGetWithUserAgent(pageUrl, "facebookexternalhit/1.1", 8000);
                            if (botHtml != null && !botHtml.isEmpty()) {
                                String ogPlTitle = extractFirstMetaContent(botHtml, "og:title");
                                String plTitle = !ogPlTitle.isEmpty() ? ogPlTitle : ("Imported Spotify " + ("album".equals(entityType) ? "Album" : "Playlist"));
                                String plCover = extractFirstMetaContent(botHtml, "og:image");

                                List<String> trackUrls = new ArrayList<>();
                                for (String rawSongUrl : extractMetaContents(botHtml, "music:song")) {
                                    String cleanSongUrl = rawSongUrl.split("\\?")[0].trim();
                                    if (cleanSongUrl.startsWith("https://open.spotify.com/track/") && !trackUrls.contains(cleanSongUrl)) {
                                        trackUrls.add(cleanSongUrl);
                                        if (trackUrls.size() >= 100) break;
                                    }
                                }

                                if (!trackUrls.isEmpty()) {
                                    ExecutorService pool = Executors.newFixedThreadPool(Math.min(8, trackUrls.size()));
                                    List<java.util.concurrent.Future<JSONObject>> futures = new ArrayList<>();
                                    final String defaultArt = plCover;
                                    for (String tUrl : trackUrls) {
                                        futures.add(pool.submit(() -> {
                                            String tkHtml = httpGetWithUserAgent(tUrl, "facebookexternalhit/1.1", 5000);
                                            if (tkHtml == null) return null;
                                            String trTitle = extractFirstMetaContent(tkHtml, "og:title");
                                            String trArtist = extractFirstMetaContent(tkHtml, "music:musician_description");
                                            if (trArtist.isEmpty()) {
                                                String ogDesc = extractFirstMetaContent(tkHtml, "og:description");
                                                if (!ogDesc.isEmpty()) {
                                                    trArtist = ogDesc.split("·")[0].trim();
                                                }
                                            }
                                            if (trTitle.isEmpty()) return null;
                                            JSONObject item = new JSONObject();
                                            item.put("title", trTitle);
                                            item.put("artist", trArtist);
                                            item.put("duration", 0);
                                            item.put("artwork", defaultArt);
                                            item.put("sourceId", tUrl.substring(tUrl.lastIndexOf('/') + 1));
                                            return item;
                                        }));
                                    }
                                    JSONArray outTracks = new JSONArray();
                                    for (java.util.concurrent.Future<JSONObject> f : futures) {
                                        try {
                                            JSONObject obj = f.get();
                                            if (obj != null) outTracks.put(obj);
                                        } catch (Exception ignored) {}
                                    }
                                    pool.shutdownNow();
                                    if (outTracks.length() > 0) {
                                        result.put("success", true);
                                        result.put("title", plTitle);
                                        result.put("coverUrl", plCover);
                                        result.put("totalTracks", outTracks.length());
                                        result.put("tracks", outTracks);
                                        return result;
                                    }
                                }
                            }
                        } catch (Exception botEx) {
                            Log.w(TAG, "Spotify bot meta fallback error: " + botEx.getMessage());
                        }
                    }

                    // Fallback to Spotify oEmbed ONLY IF single track (never for playlist)
                    if ("track".equals(entityType)) {
                        try {
                            String oEmbedUrl = "https://open.spotify.com/oembed?url=" + URLEncoder.encode(url, "UTF-8");
                            String oEmbedResp = httpGet(oEmbedUrl, 5000);
                            if (oEmbedResp != null && !oEmbedResp.isEmpty()) {
                                JSONObject oe = new JSONObject(oEmbedResp);
                                String title = oe.optString("title", "Spotify Track");
                                String cover = oe.optString("thumbnail_url", "");
                                String author = oe.optString("author_name", "");
                                JSONArray outTracks = new JSONArray();
                                JSONObject item = new JSONObject();
                                item.put("title", title);
                                item.put("artist", author);
                                item.put("duration", 0);
                                item.put("artwork", cover);
                                outTracks.put(item);

                                result.put("success", true);
                                result.put("title", title);
                                result.put("coverUrl", cover);
                                result.put("totalTracks", 1);
                                result.put("tracks", outTracks);
                                return result;
                            }
                        } catch (Exception ignored) {}
                    }

                    result.put("success", false);
                    result.put("error", "Could not extract songs from Spotify (" + entityType + " " + entityId + "). If this is a private, Collaborative, or personalized Made-For-You Mix (Daily Mix / Blend / Daylist), Spotify restricts third-party access—paste songs in Text / List tab instead.");
                    return result;
                }
            }

            // --- 2. YOUTUBE ---
            if ("youtube".equals(platform) && url != null) {
                url = resolveRedirectUrl(url, 5);
                String listId = "";
                java.util.regex.Pattern pList = java.util.regex.Pattern.compile("(?:list=)([a-zA-Z0-9_-]+)");
                java.util.regex.Matcher mList = pList.matcher(url);
                if (mList.find()) {
                    listId = mList.group(1);
                }

                // If playlist ID found, try InnerTube API first (next for RD/mixes + browse WEB_REMIX/WEB) then HTML fallback
                String videoId = "";
                java.util.regex.Pattern pVid = java.util.regex.Pattern.compile("(?:[?&]v=|youtu\\.be/)([a-zA-Z0-9_-]{11})");
                java.util.regex.Matcher mVid = pVid.matcher(url);
                if (mVid.find()) {
                    videoId = mVid.group(1);
                }

                if (!listId.isEmpty()) {
                    boolean preferMusic = url.contains("music.youtube.com") || listId.startsWith("RD") || listId.startsWith("OLAK");
                    // 1a. For Radio/Mix lists (RD...) or watch?v=...&list=..., query InnerTube /next endpoint first
                    if (listId.startsWith("RD") || !videoId.isEmpty()) {
                        try {
                            String nextEp = preferMusic
                                ? "https://music.youtube.com/youtubei/v1/next?prettyPrint=false"
                                : "https://www.youtube.com/youtubei/v1/next?prettyPrint=false";
                            String nextClient = preferMusic ? "WEB_REMIX" : "WEB";
                            String nextVer = preferMusic ? "1.20241120.01.00" : "2.20241120.01.00";
                            String nextOrigin = preferMusic ? "https://music.youtube.com" : "https://www.youtube.com";
                            String vidField = !videoId.isEmpty() ? ("\"videoId\":\"" + videoId + "\",") : "";
                            String nextPayload = "{\"context\":{\"client\":{\"clientName\":\"" + nextClient + "\",\"clientVersion\":\"" + nextVer + "\",\"hl\":\"en\",\"gl\":\"US\"}}," + vidField + "\"playlistId\":\"" + listId + "\"}";
                            String nextResp = httpPostJson(nextEp, nextPayload, nextOrigin, 9000);
                            if (nextResp != null && !nextResp.isEmpty()) {
                                JSONObject json = new JSONObject(nextResp);
                                JSONArray rawTracks = new JSONArray();
                                extractYouTubeTracksRecursive(json, rawTracks);
                                JSONArray outTracks = deduplicateTracksByTitleAndId(rawTracks);
                                if (outTracks.length() > 0) {
                                    String cover = outTracks.getJSONObject(0).optString("artwork", "");
                                    result.put("success", true);
                                    result.put("title", "YouTube Mix Playlist");
                                    result.put("coverUrl", cover);
                                    result.put("totalTracks", outTracks.length());
                                    result.put("tracks", outTracks);
                                    return result;
                                }
                            }
                        } catch (Exception nextEx) {
                            Log.w(TAG, "YouTube InnerTube next error: " + nextEx.getMessage());
                        }
                    }

                    String browseId = listId.startsWith("VL") ? listId : "VL" + listId;
                    String[][] innerTubeConfigs = preferMusic
                        ? new String[][]{
                            {"https://music.youtube.com/youtubei/v1/browse?prettyPrint=false", "WEB_REMIX", "1.20241120.01.00", "https://music.youtube.com"},
                            {"https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", "WEB", "2.20241120.01.00", "https://www.youtube.com"}
                        }
                        : new String[][]{
                            {"https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", "WEB", "2.20241120.01.00", "https://www.youtube.com"},
                            {"https://music.youtube.com/youtubei/v1/browse?prettyPrint=false", "WEB_REMIX", "1.20241120.01.00", "https://music.youtube.com"}
                        };

                    for (String[] cfg : innerTubeConfigs) {
                        try {
                            String itPayload = "{\"context\":{\"client\":{\"clientName\":\"" + cfg[1] + "\",\"clientVersion\":\"" + cfg[2] + "\",\"hl\":\"en\",\"gl\":\"US\"}},\"browseId\":\"" + browseId + "\"}";
                            String itResp = httpPostJson(cfg[0], itPayload, cfg[3], 9000);
                            if (itResp != null && !itResp.isEmpty()) {
                                JSONObject json = new JSONObject(itResp);
                                JSONArray rawTracks = new JSONArray();
                                extractYouTubeTracksRecursive(json, rawTracks);
                                JSONArray outTracks = deduplicateTracksByTitleAndId(rawTracks);

                                if (outTracks.length() > 0) {
                                    String title = "YouTube Playlist";
                                    JSONObject meta = json.optJSONObject("metadata");
                                    if (meta != null && meta.has("playlistMetadataRenderer")) {
                                        title = meta.getJSONObject("playlistMetadataRenderer").optString("title", title);
                                    } else {
                                        JSONObject header = json.optJSONObject("header");
                                        if (header != null && header.has("playlistHeaderRenderer")) {
                                            JSONObject tObj = header.getJSONObject("playlistHeaderRenderer").optJSONObject("title");
                                            if (tObj != null) title = tObj.optString("simpleText", title);
                                        }
                                        JSONObject micro = json.optJSONObject("microformat");
                                        if ("YouTube Playlist".equals(title) && micro != null && micro.has("microformatDataRenderer")) {
                                            title = micro.getJSONObject("microformatDataRenderer").optString("title", title);
                                        }
                                    }
                                    String cover = outTracks.getJSONObject(0).optString("artwork", "");
                                    result.put("success", true);
                                    result.put("title", title);
                                    result.put("coverUrl", cover);
                                    result.put("totalTracks", outTracks.length());
                                    result.put("tracks", outTracks);
                                    return result;
                                }
                            }
                        } catch (Exception itEx) {
                            Log.w(TAG, "YouTube InnerTube parse error (" + cfg[1] + "): " + itEx.getMessage());
                        }
                    }

                    // Secondary fallback: Direct HTML ytInitialData parse
                    String plUrl = "https://www.youtube.com/playlist?list=" + listId;
                    String html = httpGet(plUrl, 8000);
                    if (html != null && !html.isEmpty()) {
                        String marker = "ytInitialData = ";
                        int start = html.indexOf(marker);
                        if (start != -1) {
                            int end = html.indexOf(";</script>", start);
                            if (end == -1) end = html.indexOf("</script>", start);
                            if (end > start) {
                                String jsonStr = html.substring(start + marker.length(), end);
                                try {
                                    JSONObject json = new JSONObject(jsonStr);
                                    JSONArray rawTracks = new JSONArray();
                                    extractYouTubeTracksRecursive(json, rawTracks);
                                    JSONArray outTracks = deduplicateTracksByTitleAndId(rawTracks);

                                    String title = "YouTube Playlist";
                                    JSONObject meta = json.optJSONObject("metadata");
                                    if (meta != null && meta.has("playlistMetadataRenderer")) {
                                        title = meta.getJSONObject("playlistMetadataRenderer").optString("title", title);
                                    } else {
                                        JSONObject micro = json.optJSONObject("microformat");
                                        if (micro != null && micro.has("microformatDataRenderer")) {
                                            title = micro.getJSONObject("microformatDataRenderer").optString("title", title);
                                        }
                                    }

                                    String cover = "";
                                    if (outTracks.length() > 0) {
                                        cover = outTracks.getJSONObject(0).optString("artwork", "");
                                    }

                                    if (outTracks.length() > 0) {
                                        result.put("success", true);
                                        result.put("title", title);
                                        result.put("coverUrl", cover);
                                        result.put("totalTracks", outTracks.length());
                                        result.put("tracks", outTracks);
                                        return result;
                                    }
                                } catch (Exception e) {
                                    Log.w(TAG, "YouTube parse JSON error: " + e.getMessage());
                                }
                            }
                        }
                    }

                    // For YouTube playlists, do NOT fall back to single-video oEmbed
                    result.put("success", false);
                    result.put("error", "Could not extract tracks from this YouTube playlist. You can import all songs by pasting their titles into the 'Text / List' tab!");
                    return result;
                }

                // Fallback ONLY for single YouTube video (no playlist listId)
                String oEmbedUrl = "https://www.youtube.com/oembed?url=" + URLEncoder.encode(url, "UTF-8") + "&format=json";
                String oEmbedResp = httpGet(oEmbedUrl, 5000);
                if (oEmbedResp != null && !oEmbedResp.isEmpty()) {
                    try {
                        JSONObject oe = new JSONObject(oEmbedResp);
                        String title = oe.optString("title", "YouTube Track");
                        String cover = oe.optString("thumbnail_url", "");
                        String author = oe.optString("author_name", "");
                        JSONArray outTracks = new JSONArray();
                        JSONObject item = new JSONObject();
                        item.put("title", title);
                        item.put("artist", author);
                        item.put("duration", 0);
                        item.put("artwork", cover);
                        outTracks.put(item);

                        result.put("success", true);
                        result.put("title", title);
                        result.put("coverUrl", cover);
                        result.put("totalTracks", 1);
                        result.put("tracks", outTracks);
                        return result;
                    } catch (Exception ignored) {}
                }
            }

            // --- 3. JIOSAAVN ---
            if ("jiosaavn".equals(platform) && url != null) {
                url = resolveRedirectUrl(url, 5);

                // Check if single song on JioSaavn
                if (url.contains("/song/")) {
                    java.util.regex.Pattern pSong = java.util.regex.Pattern.compile("/song/[^/]+/([a-zA-Z0-9_,]+)");
                    java.util.regex.Matcher mSong = pSong.matcher(url);
                    if (mSong.find()) {
                        String songToken = mSong.group(1);
                        String songApiUrl = "https://www.jiosaavn.com/api.php?__call=webapi.get&_format=json&_marker=0&api_version=4&ctx=web6dot0&type=song&token=" + URLEncoder.encode(songToken, "UTF-8");
                        String songResp = httpGet(songApiUrl, 8000);
                        if (songResp != null && !songResp.isEmpty()) {
                            try {
                                JSONObject sObj = new JSONObject(songResp);
                                JSONObject item = new JSONObject();
                                item.put("title", unescapeHtml(sObj.optString("title", sObj.optString("song", ""))));
                                String artist = sObj.optString("subtitle", "");
                                if (artist.isEmpty()) {
                                    JSONObject more = sObj.optJSONObject("more_info");
                                    if (more != null) artist = more.optString("primary_artists", more.optString("singers", ""));
                                }
                                item.put("artist", unescapeHtml(artist));
                                item.put("duration", sObj.optLong("duration", 0));
                                item.put("artwork", upgradeArtwork(sObj.optString("image", "")));
                                item.put("sourceId", sObj.optString("id", ""));

                                JSONArray outTracks = new JSONArray();
                                outTracks.put(item);
                                result.put("success", true);
                                result.put("title", item.optString("title", "JioSaavn Track"));
                                result.put("coverUrl", item.optString("artwork", ""));
                                result.put("totalTracks", 1);
                                result.put("tracks", outTracks);
                                return result;
                            } catch (Exception ignored) {}
                        }
                    }
                }

                String token = "";
                java.util.regex.Pattern pToken = java.util.regex.Pattern.compile("/(?:featured|playlist|mix)/[^/]+/([a-zA-Z0-9_,%-]+)");
                java.util.regex.Matcher mToken = pToken.matcher(url);
                if (mToken.find()) {
                    token = mToken.group(1);
                } else {
                    java.util.regex.Pattern pShort = java.util.regex.Pattern.compile("/s/(?:playlist|mix)/([a-zA-Z0-9_,%-]+)");
                    java.util.regex.Matcher mShort = pShort.matcher(url);
                    if (mShort.find()) token = mShort.group(1);
                }
                if (!token.isEmpty() && token.contains("%")) {
                    try {
                        token = URLDecoder.decode(token, "UTF-8");
                    } catch (Exception ignored) {}
                }

                if (token.isEmpty() && !url.contains("http") && url.length() > 10) {
                    token = url;
                }

                String listId = "";
                if (!token.isEmpty()) {
                    String tokenApiUrl = "https://www.jiosaavn.com/api.php?__call=webapi.get&_format=json&_marker=0&api_version=4&ctx=web6dot0&type=playlist&token=" + URLEncoder.encode(token, "UTF-8") + "&n=100&p=1";
                    String tokenResp = httpGet(tokenApiUrl, 8000);
                    if (tokenResp != null && !tokenResp.isEmpty()) {
                        try {
                            JSONObject tJson = new JSONObject(tokenResp);
                            listId = tJson.optString("id", "");
                            JSONArray directSongs = tJson.optJSONArray("list");
                            if (directSongs != null && directSongs.length() > 0) {
                                JSONArray outTracks = new JSONArray();
                                for (int i = 0; i < directSongs.length(); i++) {
                                    JSONObject s = directSongs.getJSONObject(i);
                                    JSONObject item = new JSONObject();
                                    item.put("title", unescapeHtml(s.optString("title", s.optString("song", ""))));
                                    String artist = s.optString("subtitle", "");
                                    if (artist.isEmpty()) {
                                        JSONObject more = s.optJSONObject("more_info");
                                        if (more != null) artist = more.optString("primary_artists", more.optString("singers", ""));
                                    }
                                    item.put("artist", unescapeHtml(artist));
                                    long dur = 0;
                                    try {
                                        dur = s.optLong("duration", 0);
                                        if (dur == 0 && s.has("more_info")) {
                                            dur = Long.parseLong(s.getJSONObject("more_info").optString("duration", "0"));
                                        }
                                    } catch (Exception ignored) {}
                                    item.put("duration", dur);
                                    item.put("artwork", upgradeArtwork(s.optString("image", "")));
                                    item.put("sourceId", "saavn_" + s.optString("id", ""));
                                    outTracks.put(item);
                                }
                                if (outTracks.length() > 0) {
                                    result.put("success", true);
                                    result.put("title", unescapeHtml(tJson.optString("title", tJson.optString("listname", "JioSaavn Playlist"))));
                                    result.put("coverUrl", upgradeArtwork(tJson.optString("image", "")));
                                    result.put("totalTracks", outTracks.length());
                                    result.put("tracks", outTracks);
                                    return result;
                                }
                            }
                        } catch (Exception ignored) {}
                    }
                }

                if (listId.isEmpty()) {
                    java.util.regex.Pattern pId = java.util.regex.Pattern.compile("listid=([0-9]+)");
                    java.util.regex.Matcher mId = pId.matcher(url);
                    if (mId.find()) listId = mId.group(1);
                }

                // If album URL on JioSaavn:
                if (listId.isEmpty() && url.contains("/album/")) {
                    java.util.regex.Pattern pAlb = java.util.regex.Pattern.compile("/album/[^/]+/([a-zA-Z0-9_,]+)");
                    java.util.regex.Matcher mAlb = pAlb.matcher(url);
                    if (mAlb.find()) {
                        String albToken = mAlb.group(1);
                        String albTokenUrl = "https://www.jiosaavn.com/api.php?__call=webapi.get&_format=json&_marker=0&api_version=4&ctx=web6dot0&type=album&token=" + URLEncoder.encode(albToken, "UTF-8");
                        String albTokenResp = httpGet(albTokenUrl, 8000);
                        if (albTokenResp != null && !albTokenResp.isEmpty()) {
                            try {
                                JSONObject aJson = new JSONObject(albTokenResp);
                                String albId = aJson.optString("id", "");
                                if (!albId.isEmpty()) {
                                    JSONObject albDet = getAlbumDetails("saavn_album_" + albId);
                                    if (albDet != null) {
                                        result.put("success", true);
                                        result.put("title", albDet.optString("title", "JioSaavn Album"));
                                        result.put("coverUrl", albDet.optString("artwork", ""));
                                        result.put("totalTracks", albDet.optJSONArray("tracks") != null ? albDet.optJSONArray("tracks").length() : 0);
                                        result.put("tracks", albDet.optJSONArray("tracks"));
                                        return result;
                                    }
                                }
                            } catch (Exception ignored) {}
                        }
                    }
                }

                if (!listId.isEmpty()) {
                    String listApiUrl = "https://www.jiosaavn.com/api.php?__call=playlist.getDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&listid=" + listId + "&n=100&p=1";
                    String listResp = httpGet(listApiUrl, 8000);
                    if (listResp != null && !listResp.isEmpty()) {
                        try {
                            JSONObject lJson = new JSONObject(listResp);
                            String title = unescapeHtml(lJson.optString("title", lJson.optString("listname", "JioSaavn Playlist")));
                            String cover = upgradeArtwork(lJson.optString("image", ""));
                            JSONArray songs = lJson.optJSONArray("list");
                            if (songs == null) songs = lJson.optJSONArray("songs");
                            JSONArray outTracks = new JSONArray();
                            if (songs != null) {
                                for (int i = 0; i < songs.length(); i++) {
                                    JSONObject s = songs.getJSONObject(i);
                                    JSONObject item = new JSONObject();
                                    item.put("title", unescapeHtml(s.optString("title", s.optString("song", ""))));
                                    String artist = s.optString("subtitle", "");
                                    if (artist.isEmpty()) {
                                        JSONObject more = s.optJSONObject("more_info");
                                        if (more != null) artist = more.optString("primary_artists", more.optString("singers", ""));
                                    }
                                    item.put("artist", unescapeHtml(artist));
                                    item.put("duration", s.optLong("duration", 0));
                                    item.put("artwork", upgradeArtwork(s.optString("image", "")));
                                    item.put("sourceId", s.optString("id", ""));
                                    outTracks.put(item);
                                }
                            }
                            result.put("success", true);
                            result.put("title", title);
                            result.put("coverUrl", cover);
                            result.put("totalTracks", outTracks.length());
                            result.put("tracks", outTracks);
                            return result;
                        } catch (Exception ignored) {}
                    }
                }
            }

            // --- 4. APPLE MUSIC ---
            if ("apple".equals(platform) && url != null) {
                url = resolveRedirectUrl(url, 5);
                // 4a. Apple Music playlist HTML (pl.xxxx)
                if (url.contains("/playlist/")) {
                    String appleHtml = httpGet(url, 9000);
                    if (appleHtml != null && !appleHtml.isEmpty()) {
                        String plTitle = "Apple Music Playlist";
                        String cover = "";
                        java.util.regex.Matcher tm = java.util.regex.Pattern.compile("<meta[^>]+property=[\"']og:title[\"'][^>]+content=[\"']([^\"']+)[\"']").matcher(appleHtml);
                        if (tm.find()) plTitle = unescapeHtml(tm.group(1)).replaceAll("\\s*-\\s*Playlist.*$", "").trim();
                        java.util.regex.Matcher cm = java.util.regex.Pattern.compile("<meta[^>]+property=[\"']og:image[\"'][^>]+content=[\"']([^\"']+)[\"']").matcher(appleHtml);
                        if (cm.find()) cover = cm.group(1);

                        String marker = "id=\"serialized-server-data\">";
                        int start = appleHtml.indexOf(marker);
                        if (start != -1) {
                            start += marker.length();
                            int end = appleHtml.indexOf("</script>", start);
                            if (end > start) {
                                try {
                                    JSONObject sJson = new JSONObject(appleHtml.substring(start, end));
                                    JSONArray rawTracks = new JSONArray();
                                    extractAppleTracksRecursive(sJson, rawTracks, cover);
                                    JSONArray outTracks = deduplicateTracksByTitleAndId(rawTracks);
                                    if (outTracks.length() > 0) {
                                        result.put("success", true);
                                        result.put("title", plTitle);
                                        result.put("coverUrl", cover);
                                        result.put("totalTracks", outTracks.length());
                                        result.put("tracks", outTracks);
                                        return result;
                                    }
                                } catch (Exception ae) {
                                    Log.w(TAG, "Apple Music JSON parse error: " + ae.getMessage());
                                }
                            }
                        }
                    }
                }

                // 4b. Numeric Apple Music / iTunes album ID
                java.util.regex.Pattern pCol = java.util.regex.Pattern.compile("(?:id=|/album/[^/]+/|/playlist/[^/]+/)([0-9]+)");
                java.util.regex.Matcher mCol = pCol.matcher(url);
                if (mCol.find()) {
                    String itunesId = mCol.group(1);
                    JSONObject itAlb = getAlbumDetails("itunes_album_" + itunesId);
                    if (itAlb != null) {
                        result.put("success", true);
                        result.put("title", itAlb.optString("title", "Apple Music Playlist"));
                        result.put("coverUrl", itAlb.optString("artwork", ""));
                        result.put("totalTracks", itAlb.optJSONArray("tracks") != null ? itAlb.optJSONArray("tracks").length() : 0);
                        result.put("tracks", itAlb.optJSONArray("tracks"));
                        return result;
                    }
                }
            }

            // --- 5. TEXT / FALLBACK ---
            if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
                // If it was a URL and all platform parsers failed, DO NOT parse URL string as song title!
                result.put("success", false);
                result.put("error", "Could not find any songs in this playlist. Please ensure the playlist is public or paste the song titles directly.");
                return result;
            }

            String[] lines = input.split("\n");
            JSONArray outTracks = new JSONArray();
            for (String line : lines) {
                line = line.trim();
                if (line.isEmpty() || line.startsWith("#")) continue;
                line = line.replaceAll("^\\d+[\\.\\-\\s]+\\s*", "").trim();
                if (line.isEmpty()) continue;

                String[] parts = line.split("\\s+[-–—]\\s+|\\s+by\\s+|,");
                JSONObject item = new JSONObject();
                if (parts.length >= 2) {
                    item.put("title", parts[0].trim());
                    item.put("artist", parts[1].trim());
                } else {
                    item.put("title", line);
                    item.put("artist", "");
                }
                outTracks.put(item);
            }

            if (outTracks.length() > 0) {
                result.put("success", true);
                result.put("title", "Imported Playlist");
                result.put("coverUrl", "");
                result.put("totalTracks", outTracks.length());
                result.put("tracks", outTracks);
                return result;
            }

            result.put("success", false);
            result.put("error", "No valid tracks found.");
            return result;
        } catch (Exception e) {
            Log.e(TAG, "inspectExternalPlaylist error: " + e.getMessage(), e);
            try {
                result.put("success", false);
                result.put("error", e.getMessage());
            } catch (Exception ignored) {}
            return result;
        }
    }

    private JSONArray deduplicateTracksByTitleAndId(JSONArray rawTracks) {
        JSONArray deduped = new JSONArray();
        if (rawTracks == null) return deduped;
        Set<String> seenKeys = new HashSet<>();
        for (int i = 0; i < rawTracks.length(); i++) {
            JSONObject item = rawTracks.optJSONObject(i);
            if (item == null) continue;
            String title = item.optString("title", "").trim();
            if (title.isEmpty()) continue;
            String sourceId = item.optString("sourceId", "").trim();
            String key = !sourceId.isEmpty() ? ("id:" + sourceId) : ("title:" + title.toLowerCase());
            if (seenKeys.contains(key)) continue;
            seenKeys.add(key);
            deduped.put(item);
        }
        return deduped;
    }

    private void extractYouTubeTracksRecursive(Object obj, JSONArray outTracks) {
        if (obj == null) return;
        if (obj instanceof JSONObject) {
            JSONObject j = (JSONObject) obj;
            // Format 1: Modern YouTube lockupViewModel
            if (j.has("lockupViewModel")) {
                try {
                    JSONObject lm = j.getJSONObject("lockupViewModel");
                    JSONObject meta = lm.optJSONObject("metadata");
                    JSONObject lmMeta = meta != null ? meta.optJSONObject("lockupMetadataViewModel") : null;
                    String title = "";
                    if (lmMeta != null && lmMeta.has("title")) {
                        title = lmMeta.getJSONObject("title").optString("content", "");
                    }
                    String artist = "";
                    if (lmMeta != null && lmMeta.has("metadata")) {
                        JSONObject cm = lmMeta.getJSONObject("metadata").optJSONObject("contentMetadataViewModel");
                        if (cm != null) {
                            JSONArray rows = cm.optJSONArray("metadataRows");
                            if (rows != null && rows.length() > 0) {
                                JSONArray parts = rows.getJSONObject(0).optJSONArray("metadataParts");
                                if (parts != null && parts.length() > 0) {
                                    JSONObject textObj = parts.getJSONObject(0).optJSONObject("text");
                                    if (textObj != null) artist = textObj.optString("content", "");
                                }
                            }
                        }
                    }
                    String artwork = "";
                    JSONObject cImg = lm.optJSONObject("contentImage");
                    if (cImg != null && cImg.has("thumbnailViewModel")) {
                        JSONObject tvm = cImg.getJSONObject("thumbnailViewModel");
                        JSONObject img = tvm.optJSONObject("image");
                        if (img != null) {
                            JSONArray sources = img.optJSONArray("sources");
                            if (sources != null && sources.length() > 0) {
                                artwork = sources.getJSONObject(sources.length() - 1).optString("url", "");
                            }
                        }
                    }
                    String sourceId = lm.optString("contentId", "");
                    if (!title.isEmpty()) {
                        JSONObject item = new JSONObject();
                        item.put("title", title);
                        item.put("artist", artist);
                        item.put("duration", 0);
                        item.put("artwork", artwork);
                        item.put("sourceId", sourceId);
                        outTracks.put(item);
                    }
                } catch (Exception ignored) {}
            }
            // Format 2: Classic playlistVideoRenderer
            if (j.has("playlistVideoRenderer")) {
                try {
                    JSONObject p = j.getJSONObject("playlistVideoRenderer");
                    String title = "";
                    JSONObject tObj = p.optJSONObject("title");
                    if (tObj != null) {
                        JSONArray runs = tObj.optJSONArray("runs");
                        if (runs != null && runs.length() > 0) {
                            title = runs.getJSONObject(0).optString("text", "");
                        } else {
                            title = tObj.optString("simpleText", "");
                        }
                    }
                    String artist = "";
                    JSONObject bObj = p.optJSONObject("shortBylineText");
                    if (bObj != null) {
                        JSONArray runs = bObj.optJSONArray("runs");
                        if (runs != null && runs.length() > 0) {
                            artist = runs.getJSONObject(0).optString("text", "");
                        }
                    }
                    long duration = p.optLong("lengthSeconds", 0);
                    String artwork = "";
                    JSONObject thumb = p.optJSONObject("thumbnail");
                    if (thumb != null) {
                        JSONArray thumbs = thumb.optJSONArray("thumbnails");
                        if (thumbs != null && thumbs.length() > 0) {
                            artwork = thumbs.getJSONObject(thumbs.length() - 1).optString("url", "");
                        }
                    }
                    String videoId = p.optString("videoId", "");
                    if (!title.isEmpty()) {
                        JSONObject item = new JSONObject();
                        item.put("title", title);
                        item.put("artist", artist);
                        item.put("duration", duration);
                        item.put("artwork", artwork);
                        item.put("sourceId", videoId);
                        outTracks.put(item);
                    }
                } catch (Exception ignored) {}
            }

            // Format 3: YouTube Music musicResponsiveListItemRenderer
            if (j.has("musicResponsiveListItemRenderer")) {
                try {
                    JSONObject mItem = j.getJSONObject("musicResponsiveListItemRenderer");
                    JSONArray cols = mItem.optJSONArray("flexColumns");
                    String title = "";
                    String artist = "";
                    if (cols != null && cols.length() > 0) {
                        JSONObject c0 = cols.getJSONObject(0).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                        if (c0 != null) {
                            JSONObject text = c0.optJSONObject("text");
                            if (text != null && text.has("runs")) {
                                JSONArray runs = text.optJSONArray("runs");
                                if (runs != null && runs.length() > 0) title = runs.getJSONObject(0).optString("text", "");
                            }
                        }
                    }
                    if (cols != null && cols.length() > 1) {
                        JSONObject c1 = cols.getJSONObject(1).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                        if (c1 != null) {
                            JSONObject text = c1.optJSONObject("text");
                            if (text != null && text.has("runs")) {
                                JSONArray runs = text.optJSONArray("runs");
                                if (runs != null && runs.length() > 0) artist = runs.getJSONObject(0).optString("text", "");
                            }
                        }
                    }
                    String artwork = "";
                    JSONObject thumbObj = mItem.optJSONObject("thumbnail");
                    if (thumbObj != null && thumbObj.has("musicThumbnailRenderer")) {
                        JSONObject mThumb = thumbObj.getJSONObject("musicThumbnailRenderer").optJSONObject("thumbnail");
                        if (mThumb != null) {
                            JSONArray thumbs = mThumb.optJSONArray("thumbnails");
                            if (thumbs != null && thumbs.length() > 0) {
                                artwork = thumbs.getJSONObject(thumbs.length() - 1).optString("url", "");
                            }
                        }
                    }
                    String videoId = "";
                    JSONObject pData = mItem.optJSONObject("playlistItemData");
                    if (pData != null) {
                        videoId = pData.optString("videoId", "");
                    }
                    if (!title.isEmpty()) {
                        JSONObject item = new JSONObject();
                        item.put("title", title);
                        item.put("artist", artist);
                        item.put("duration", 0);
                        item.put("artwork", artwork);
                        item.put("sourceId", videoId);
                        outTracks.put(item);
                    }
                } catch (Exception ignored) {}
            }

            // Format 4: YouTube & YT Music Mix/Radio playlistPanelVideoRenderer
            if (j.has("playlistPanelVideoRenderer")) {
                try {
                    JSONObject pv = j.getJSONObject("playlistPanelVideoRenderer");
                    String title = "";
                    JSONObject tObj = pv.optJSONObject("title");
                    if (tObj != null) {
                        JSONArray runs = tObj.optJSONArray("runs");
                        if (runs != null && runs.length() > 0) title = runs.getJSONObject(0).optString("text", "");
                        else title = tObj.optString("simpleText", "");
                    }
                    String artist = "";
                    JSONObject byObj = pv.optJSONObject("longBylineText");
                    if (byObj == null) byObj = pv.optJSONObject("shortBylineText");
                    if (byObj != null) {
                        JSONArray runs = byObj.optJSONArray("runs");
                        if (runs != null && runs.length() > 0) artist = runs.getJSONObject(0).optString("text", "");
                    }
                    String artwork = "";
                    JSONObject thumb = pv.optJSONObject("thumbnail");
                    if (thumb != null) {
                        JSONArray thumbs = thumb.optJSONArray("thumbnails");
                        if (thumbs != null && thumbs.length() > 0) {
                            artwork = thumbs.getJSONObject(thumbs.length() - 1).optString("url", "");
                        }
                    }
                    String videoId = pv.optString("videoId", "");
                    if (!title.isEmpty()) {
                        JSONObject item = new JSONObject();
                        item.put("title", title);
                        item.put("artist", artist);
                        item.put("duration", 0);
                        item.put("artwork", artwork);
                        item.put("sourceId", videoId);
                        outTracks.put(item);
                    }
                } catch (Exception ignored) {}
            }

            // Traverse keys
            java.util.Iterator<String> keys = j.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                extractYouTubeTracksRecursive(j.opt(k), outTracks);
            }
        } else if (obj instanceof JSONArray) {
            JSONArray arr = (JSONArray) obj;
            for (int i = 0; i < arr.length(); i++) {
                extractYouTubeTracksRecursive(arr.opt(i), outTracks);
            }
        }
    }

    private void extractAppleTracksRecursive(Object obj, JSONArray outTracks, String defaultArtwork) {
        if (obj == null) return;
        if (obj instanceof JSONObject) {
            JSONObject j = (JSONObject) obj;
            String artistName = j.optString("artistName", "").trim();
            String trackTitle = j.optString("title", "").trim();
            if (!artistName.isEmpty() && !trackTitle.isEmpty()) {
                try {
                    String art = defaultArtwork != null ? defaultArtwork : "";
                    JSONObject artworkObj = j.optJSONObject("artwork");
                    if (artworkObj != null) {
                        JSONObject tpl = artworkObj.optJSONObject("dictionary");
                        String urlTpl = tpl != null ? tpl.optString("url", "") : artworkObj.optString("url", "");
                        if (!urlTpl.isEmpty()) {
                            art = urlTpl.replace("{w}", "500").replace("{h}", "500").replace("{f}", "jpg");
                        }
                    }
                    String sid = j.optString("id", "");
                    if (sid.isEmpty()) {
                        JSONObject imp = j.optJSONObject("impressionMetrics");
                        JSONObject fields = imp != null ? imp.optJSONObject("fields") : null;
                        if (fields != null) sid = fields.optString("id", "");
                    }
                    JSONObject item = new JSONObject();
                    item.put("title", unescapeHtml(trackTitle));
                    item.put("artist", unescapeHtml(artistName));
                    item.put("duration", j.optLong("duration", 0) / 1000);
                    item.put("artwork", art);
                    item.put("sourceId", sid);
                    outTracks.put(item);
                } catch (Exception ignored) {}
            }

            java.util.Iterator<String> keys = j.keys();
            while (keys.hasNext()) {
                extractAppleTracksRecursive(j.opt(keys.next()), outTracks, defaultArtwork);
            }
        } else if (obj instanceof JSONArray) {
            JSONArray arr = (JSONArray) obj;
            for (int i = 0; i < arr.length(); i++) {
                extractAppleTracksRecursive(arr.opt(i), outTracks, defaultArtwork);
            }
        }
    }

    private static String unescapeHtml(String text) {
        if (text == null) return "";
        return text.replace("&amp;", "&")
                   .replace("&quot;", "\"")
                   .replace("&#039;", "'")
                   .replace("&lt;", "<")
                   .replace("&gt;", ">");
    }

    private static String upgradeArtwork(String raw) {
        if (raw == null || raw.isEmpty()) {
            return "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500";
        }
        if (raw.contains("saavncdn.com")) {
            return raw.replace("150x150.jpg", "500x500.jpg")
                      .replace("50x50.jpg", "500x500.jpg");
        }
        if (raw.contains("mzstatic.com")) {
            return raw.replace("100x100bb.jpg", "600x600bb.jpg");
        }
        return raw;
    }

    private static final Set<String> OST_INTENT_TOKENS = new HashSet<>(Arrays.asList(
            "ost", "bgm", "score", "soundtrack", "theme", "background"
    ));
    private static final Set<String> SEARCH_QUALIFIER_TOKENS = new HashSet<>(Arrays.asList(
            "ost", "bgm", "score", "soundtrack", "original", "motion", "picture",
            "background", "album", "songs", "song", "audio", "jukebox", "full", "movie"
    ));

    private List<String> tokenizeSearchWords(String text) {
        List<String> out = new ArrayList<>();
        if (text == null || text.isEmpty()) return out;
        String cleaned = text.toLowerCase().replace("&amp;", " ").replaceAll("[^a-z0-9]+", " ").trim();
        if (cleaned.isEmpty()) return out;
        for (String tok : cleaned.split("\\s+")) {
            if (!tok.isEmpty()) out.add(tok);
        }
        return out;
    }

    private String extractCoreMediaTitle(String title) {
        if (title == null) return "";
        String cleaned = title
                .replace("&amp;", "&")
                .replaceAll("\\([^)]*\\)", " ")
                .replaceAll("\\[[^\\]]*\\]", " ")
                .replaceAll("(?i)\\s*-\\s*(original\\s+motion\\s+picture\\s+soundtrack|original\\s+background\\s+score|original\\s+score|ost|bgm|single|ep|from\\s+.*|tamil|telugu|hindi|malayalam|kannada).*$", " ")
                .replaceAll("\\s+", " ")
                .trim();
        return cleaned.isEmpty() ? title.trim() : cleaned;
    }

    private boolean textContainsOstCue(String text) {
        if (text == null || text.isEmpty()) return false;
        String lower = text.toLowerCase();
        return lower.contains("ost") || lower.contains("bgm") || lower.contains("score")
                || lower.contains("soundtrack") || lower.contains("background")
                || lower.contains("theme") || lower.contains("instrumental");
    }

    private int[] computeWordTokenCoverage(List<String> needleTokens, List<String> haystackTokens) {
        int exactCount = 0;
        int prefixCount = 0;
        for (String needle : needleTokens) {
            if (haystackTokens.contains(needle)) {
                exactCount++;
            } else if (needle.length() >= 4) {
                for (String h : haystackTokens) {
                    if (h.startsWith(needle)) {
                        prefixCount++;
                        break;
                    }
                }
            }
        }
        return new int[]{exactCount, prefixCount};
    }

    private int computeAlbumLexicalScore(JSONObject album, List<String> coreTokens, String normFullQ, String normCoreQ, boolean hasOstIntent) {
        if (coreTokens.isEmpty()) return 0;
        String titleRaw = album.optString("title", "");
        String artistRaw = album.optString("artist", "");
        String coreTitle = extractCoreMediaTitle(titleRaw);

        List<String> titleTokens = tokenizeSearchWords(titleRaw);
        List<String> coreTitleTokens = tokenizeSearchWords(coreTitle);
        List<String> artistTokens = tokenizeSearchWords(artistRaw);

        String titleNorm = String.join("", titleTokens);
        String coreTitleNorm = String.join("", coreTitleTokens);
        String corePhrase = String.join(" ", coreTokens);

        int lexical = 0;
        if (titleNorm.equals(normFullQ)) {
            lexical += 3800;
        } else if (coreTitleNorm.equals(normCoreQ)) {
            lexical += 3400;
        } else if (String.join(" ", coreTitleTokens).startsWith(corePhrase + " ")) {
            lexical += 2100;
        }

        int[] titleCov = computeWordTokenCoverage(coreTokens, titleTokens);
        int[] artistCov = computeWordTokenCoverage(coreTokens, artistTokens);
        if (titleCov[0] == coreTokens.size()) {
            lexical += 1600;
            int extraWords = Math.max(0, coreTitleTokens.size() - coreTokens.size());
            lexical -= Math.min(450, extraWords * 90);
        } else if (titleCov[0] > 0 || titleCov[1] > 0) {
            double ratio = (titleCov[0] + titleCov[1] * 0.55) / coreTokens.size();
            lexical += (int) Math.round(ratio * 950);
        } else if (artistCov[0] == coreTokens.size()) {
            lexical += 550;
        } else if (artistCov[0] > 0) {
            double ratio = (artistCov[0] + artistCov[1] * 0.55) / coreTokens.size();
            lexical += (int) Math.round(ratio * 320);
        }

        return lexical;
    }

    private int computeTrackLexicalScore(JSONObject track, List<String> coreTokens, String normFullQ, String normCoreQ) {
        if (coreTokens.isEmpty()) return 0;
        String titleRaw = track.optString("title", "");
        String albumRaw = track.optString("album", "");
        String artistRaw = track.optString("artist", "");

        String coreTitle = extractCoreMediaTitle(titleRaw);
        String coreAlbum = extractCoreMediaTitle(albumRaw);

        List<String> titleTokens = tokenizeSearchWords(titleRaw);
        List<String> coreTitleTokens = tokenizeSearchWords(coreTitle);
        List<String> albumTokens = tokenizeSearchWords(albumRaw);
        List<String> coreAlbumTokens = tokenizeSearchWords(coreAlbum);
        List<String> artistTokens = tokenizeSearchWords(artistRaw);

        String titleNorm = String.join("", titleTokens);
        String coreTitleNorm = String.join("", coreTitleTokens);
        String coreAlbumNorm = String.join("", coreAlbumTokens);
        String corePhrase = String.join(" ", coreTokens);

        int lexical = 0;
        if (titleNorm.equals(normFullQ)) {
            lexical += 3400;
        } else if (coreTitleNorm.equals(normCoreQ)) {
            lexical += 2900;
        } else if (String.join(" ", coreTitleTokens).startsWith(corePhrase + " ")) {
            lexical += 1700;
        } else {
            int[] titleCov = computeWordTokenCoverage(coreTokens, titleTokens);
            if (titleCov[0] == coreTokens.size()) {
                lexical += 1400;
            } else if (titleCov[0] > 0 || titleCov[1] > 0) {
                double ratio = (titleCov[0] + titleCov[1] * 0.55) / coreTokens.size();
                lexical += (int) Math.round(ratio * 750);
            }
        }

        if (coreAlbumNorm.equals(normCoreQ)) {
            lexical += 2100;
        } else {
            int[] albCov = computeWordTokenCoverage(coreTokens, albumTokens);
            if (albCov[0] == coreTokens.size()) {
                lexical += 1350;
            } else if (albCov[0] > 0 || albCov[1] > 0) {
                double ratio = (albCov[0] + albCov[1] * 0.55) / coreTokens.size();
                lexical += (int) Math.round(ratio * 600);
            }
        }

        int[] artCov = computeWordTokenCoverage(coreTokens, artistTokens);
        if (artCov[0] == coreTokens.size()) {
            lexical += 950;
        } else if (artCov[0] > 0) {
            double ratio = (artCov[0] + artCov[1] * 0.55) / coreTokens.size();
            lexical += (int) Math.round(ratio * 420);
        }

        return lexical;
    }

    private JSONObject searchOnlineCatalog(String query, String language, int limit) {
        JSONObject bundle = new JSONObject();
        JSONArray tracks = new JSONArray();
        JSONArray artists = new JSONArray();
        JSONArray albums = new JSONArray();
        Map<String, JSONObject> seenArtists = new HashMap<>();
        Map<String, JSONObject> seenAlbums = new HashMap<>();

        if (query == null || query.trim().isEmpty()) {
            try {
                bundle.put("tracks", tracks);
                bundle.put("artists", artists);
                bundle.put("albums", albums);
            } catch (Exception ignored) {}
            return bundle;
        }

        String cleanQuery = query.trim();
        String canonicalQuery = resolveArtistAlias(cleanQuery);
        String qLower = canonicalQuery.toLowerCase();
        boolean isGenericDiscoveryQuery = qLower.matches(".*\\b(hits|top|trending|chill|vibes|party|classics|essentials|discoveries|beats|lounge|wave)\\b.*");
        String queryWithLang = canonicalQuery;
        if (isGenericDiscoveryQuery && language != null && !language.isEmpty() && !"All".equalsIgnoreCase(language) && !qLower.contains(language.toLowerCase())) {
            queryWithLang = canonicalQuery + " " + language;
        }

        try {
            // 0. Dedicated JioSaavn Artist Search to resolve verified artists & official discographies
            String saavnArtistId = null;
            String saavnArtistOfficialName = null;
            String normCleanQ = cleanQuery.toLowerCase().replaceAll("[^a-z0-9]", "");
            String normCanonQ = canonicalQuery.toLowerCase().replaceAll("[^a-z0-9]", "");
            List<String> allQueryTokens = tokenizeSearchWords(cleanQuery);
            boolean hasOstIntent = false;
            List<String> coreQueryTokens = new ArrayList<>();
            for (String tok : allQueryTokens) {
                if (OST_INTENT_TOKENS.contains(tok)) {
                    hasOstIntent = true;
                }
                if (!SEARCH_QUALIFIER_TOKENS.contains(tok)) {
                    coreQueryTokens.add(tok);
                }
            }
            if (coreQueryTokens.isEmpty()) {
                coreQueryTokens.addAll(allQueryTokens);
            }
            String coreSearchQuery = coreQueryTokens.isEmpty() ? cleanQuery : String.join(" ", coreQueryTokens);
            String normCoreQ = String.join("", coreQueryTokens);
            try {
                String artistSearchUrl = "https://www.jiosaavn.com/api.php?__call=search.getArtistResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=" + URLEncoder.encode(canonicalQuery, "UTF-8") + "&n=6&p=1";
                String artistSearchResp = httpGet(artistSearchUrl, 4500);
                if (artistSearchResp != null && !artistSearchResp.isEmpty()) {
                    JSONObject aJson = new JSONObject(artistSearchResp);
                    JSONArray aResults = aJson.optJSONArray("results");
                    if (aResults != null && aResults.length() > 0) {
                        for (int i = 0; i < aResults.length(); i++) {
                            JSONObject cand = aResults.getJSONObject(i);
                            String cName = unescapeHtml(cand.optString("name", "")).trim();
                            String cId = cand.optString("id", "");
                            if (cName.isEmpty() || cId.isEmpty() || isCompoundArtistName(cName)) continue;
                            String cLower = cName.toLowerCase();
                            if (cLower.matches(".*\\b(fan|fans|status|remix|remixes|club|dj|mashup|edit|slowed|reverb|cover|tribute|parody|lyrics|bgm|loop|leaks|unofficial|mix|beats|whatsapp|shorts|reels)\\b.*")) {
                                continue;
                            }
                            String candImg = cand.optString("image", "");
                            if (candImg.contains("artist-default-")) continue;
                            String cCanonical = resolveArtistAlias(cName);
                            String cNorm = cLower.replaceAll("[^a-z0-9]", "");
                            String cCanonNorm = cCanonical.toLowerCase().replaceAll("[^a-z0-9]", "");
                            boolean nameMatchesQuery = cNorm.equals(normCanonQ) || cNorm.equals(normCleanQ)
                                || cCanonNorm.equals(normCanonQ) || cCanonNorm.equals(normCleanQ)
                                || cNorm.startsWith(normCanonQ) || cNorm.startsWith(normCleanQ);
                            boolean verifiedMatch = (cand.optInt("entity", 0) == 1 && nameMatchesQuery) || isVerifiedArtist(cName);
                            if (verifiedMatch) {
                                if (saavnArtistId == null && (nameMatchesQuery || i == 0)) {
                                    saavnArtistId = cId;
                                    saavnArtistOfficialName = cCanonical;
                                }
                                if (!seenArtists.containsKey(cCanonNorm)) {
                                    JSONObject artObj = new JSONObject();
                                    artObj.put("id", "artist_" + cId + "__" + URLEncoder.encode(cCanonical, "UTF-8"));
                                    artObj.put("name", cCanonical);
                                    artObj.put("avatar", upgradeArtwork(candImg));
                                    artObj.put("genre", isVerifiedArtist(cCanonical) ? "Composer & Music Director" : "Artist");
                                    artObj.put("verified", true);
                                    seenArtists.put(cName.toLowerCase(), artObj);
                                    seenArtists.put(cNorm, artObj);
                                    seenArtists.put(cCanonNorm, artObj);
                                    artists.put(artObj);
                                }
                            }
                        }
                    }
                }
            } catch (Exception e) {
                Log.w(TAG, "search.getArtistResults error: " + e.getMessage());
            }

            // 0b. If verified artist found, fetch their official top albums and popular tracks
            if (saavnArtistId != null && !saavnArtistId.isEmpty()) {
                try {
                    String pageUrl = "https://www.jiosaavn.com/api.php?__call=artist.getArtistPageDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&artistId=" + saavnArtistId;
                    String pageResp = httpGet(pageUrl, 4500);
                    if (pageResp != null && !pageResp.isEmpty()) {
                        JSONObject pageJson = new JSONObject(pageResp);
                        int fanCount = 0;
                        try { fanCount = Integer.parseInt(pageJson.optString("fan_count", "0")); } catch (Exception ignored) {}
                        if (artists.length() > 0) {
                            artists.getJSONObject(0).put("monthlyListeners", fanCount);
                            artists.getJSONObject(0).put("fanCount", fanCount);
                        }

                        // Add official top albums to albums
                        JSONArray topAlbs = pageJson.optJSONArray("topAlbums");
                        if (topAlbs != null) {
                            for (int i = 0; i < topAlbs.length(); i++) {
                                JSONObject alb = topAlbs.getJSONObject(i);
                                String aId = alb.optString("id", "");
                                if (aId.isEmpty()) continue;
                                String aTitle = unescapeHtml(alb.optString("title", alb.optString("name", "")));
                                String aImg = upgradeArtwork(alb.optString("image", ""));
                                String albKey = aTitle.toLowerCase();
                                if (!seenAlbums.containsKey(albKey)) {
                                    JSONObject albObj = new JSONObject();
                                    albObj.put("id", "saavn_album_" + aId);
                                    albObj.put("title", aTitle);
                                    albObj.put("artist", saavnArtistOfficialName);
                                    albObj.put("artwork", aImg);
                                    albObj.put("year", alb.optInt("year", 2024));
                                    albObj.put("genre", alb.optString("language", "Soundtrack"));
                                    albObj.put("trackCount", 6);
                                    seenAlbums.put(albKey, albObj);
                                    albums.put(albObj);
                                }
                            }
                        }

                        // Add official top tracks with decrypted 320k stream URLs
                        JSONArray topSongs = pageJson.optJSONArray("topSongs");
                        if (topSongs != null) {
                            for (int i = 0; i < Math.min(topSongs.length(), 10); i++) {
                                JSONObject s = topSongs.getJSONObject(i);
                                String sId = s.optString("id", "");
                                if (sId.isEmpty()) continue;
                                String trackId = "saavn_" + sId;
                                String sTitle = unescapeHtml(s.optString("title", s.optString("song", "")));
                                String sArtist = unescapeHtml(s.optString("subtitle", saavnArtistOfficialName));
                                String sImg = upgradeArtwork(s.optString("image", ""));
                                JSONObject moreInfo = s.optJSONObject("more_info");
                                String sAlbum = "Soundtrack";
                                String sAlbId = "";
                                int dur = 210;
                                String directAudioUrl = null;
                                if (moreInfo != null) {
                                    sAlbum = unescapeHtml(moreInfo.optString("album", "Soundtrack"));
                                    sAlbId = moreInfo.optString("album_id", "");
                                    try { dur = Integer.parseInt(moreInfo.optString("duration", "210")); } catch (Exception ignored) {}
                                    String encUrl = moreInfo.optString("encrypted_media_url", "");
                                    if (!encUrl.isEmpty()) {
                                        directAudioUrl = decryptSaavnMediaUrl(encUrl, "HIGH");
                                        if (directAudioUrl != null && !directAudioUrl.isEmpty()) {
                                            streamUrlCache.put(trackId, directAudioUrl);
                                            streamUrlCache.put(trackId + "_HIGH", directAudioUrl);
                                            streamUrlCache.put(trackId + "_STANDARD", directAudioUrl.replace("_320.mp4", "_160.mp4"));
                                        }
                                    }
                                }
                                String audioUrl = (directAudioUrl != null && !directAudioUrl.isEmpty())
                                        ? directAudioUrl
                                        : "/api/v1/tracks/online/" + trackId + "/stream";

                                JSONObject tObj = new JSONObject();
                                tObj.put("id", trackId);
                                tObj.put("title", sTitle);
                                tObj.put("artist", sArtist);
                                tObj.put("artistId", "artist_" + saavnArtistId + "__" + URLEncoder.encode(saavnArtistOfficialName, "UTF-8"));
                                tObj.put("album", sAlbum);
                                tObj.put("albumId", sAlbId.isEmpty() ? "" : "saavn_album_" + sAlbId);
                                tObj.put("duration", dur);
                                tObj.put("genre", "Soundtrack");
                                tObj.put("artwork", sImg);
                                tObj.put("audioUrl", audioUrl);
                                tObj.put("playCount", s.optInt("play_count", 400000));
                                tObj.put("isOnline", true);
                                tObj.put("codec", "AAC");
                                tObj.put("bitrate", 320);
                                tObj.put("qualityTier", "HIGH");
                                tObj.put("year", s.optInt("year", 2024));

                                JSONArray trackVariants = new JSONArray();
                                JSONObject v320 = new JSONObject();
                                v320.put("id", trackId + "_high");
                                v320.put("trackId", trackId);
                                v320.put("qualityTier", "HIGH");
                                v320.put("codec", "AAC");
                                v320.put("bitrate", 320);
                                v320.put("sampleRate", 44100);
                                v320.put("mimeType", "audio/mp4");
                                v320.put("streamUrl", audioUrl.replace("_160.mp4", "_320.mp4").replace("_96.mp4", "_320.mp4"));
                                trackVariants.put(v320);
                                tObj.put("variants", trackVariants);

                                tracks.put(tObj);
                            }
                        }
                    }
                } catch (Exception e) {
                    Log.w(TAG, "artist.getArtistPageDetails error: " + e.getMessage());
                }
            }

            // 1. Search JioSaavn tracks (fetch page 1 & page 2 so newly dropped singles/OSTs past #40 aren't missed)
            String encodedQ = URLEncoder.encode(queryWithLang, "UTF-8");
            JSONArray combinedSaavnResults = new JSONArray();
            String saavnUrl = "https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=" + encodedQ + "&n=40&p=1";
            String saavnResp = httpGet(saavnUrl, 4500);

            if (saavnResp != null && !saavnResp.isEmpty()) {
                JSONObject saavnJson = new JSONObject(saavnResp);
                JSONArray p1Results = saavnJson.optJSONArray("results");
                if (p1Results != null) {
                    for (int i = 0; i < p1Results.length(); i++) {
                        combinedSaavnResults.put(p1Results.getJSONObject(i));
                    }
                    if (p1Results.length() >= 25) {
                        try {
                            String saavnP2Url = "https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=" + encodedQ + "&n=40&p=2";
                            String saavnP2Resp = httpGet(saavnP2Url, 3500);
                            if (saavnP2Resp != null && !saavnP2Resp.isEmpty()) {
                                JSONObject p2Json = new JSONObject(saavnP2Resp);
                                JSONArray p2Results = p2Json.optJSONArray("results");
                                if (p2Results != null) {
                                    for (int i = 0; i < p2Results.length(); i++) {
                                        combinedSaavnResults.put(p2Results.getJSONObject(i));
                                    }
                                }
                            }
                        } catch (Exception ignored) {}
                    }
                }
            }

            if (combinedSaavnResults.length() > 0) {
                JSONArray results = combinedSaavnResults;
                {
                    for (int i = 0; i < results.length(); i++) {
                        JSONObject item = results.getJSONObject(i);
                        String rawId = item.optString("id", "");
                        if (rawId.isEmpty()) continue;
                        String trackId = "saavn_" + rawId;

                        String title = unescapeHtml(item.optString("title", "Untitled Track"));
                        JSONObject moreInfo = item.optJSONObject("more_info");
                        String artist = "Unknown Artist";
                        String album = "Single";
                        int duration = 210;
                        String directAudioUrl = null;

                        if (moreInfo != null) {
                            String encUrl = moreInfo.optString("encrypted_media_url", "");
                            if (!encUrl.isEmpty()) {
                                directAudioUrl = decryptSaavnMediaUrl(encUrl);
                            }
                            album = unescapeHtml(moreInfo.optString("album", "Single"));
                            try {
                                duration = Integer.parseInt(moreInfo.optString("duration", "210"));
                            } catch (Exception ignored) {}

                            JSONObject artistMap = moreInfo.optJSONObject("artistMap");
                            if (artistMap != null) {
                                JSONArray primaryArtists = artistMap.optJSONArray("primary_artists");
                                if (primaryArtists != null && primaryArtists.length() > 0) {
                                    StringBuilder sb = new StringBuilder();
                                    for (int a = 0; a < primaryArtists.length(); a++) {
                                        JSONObject pa = primaryArtists.getJSONObject(a);
                                        String pName = unescapeHtml(pa.optString("name", ""));
                                        if (!pName.isEmpty()) {
                                            if (sb.length() > 0) sb.append(", ");
                                            sb.append(pName);

                                            // Extract verified solo artist (preserving numeric JioSaavn artist id when available)
                                            if (!isCompoundArtistName(pName)) {
                                                String candImg = pa.optString("image", "");
                                                boolean isDummy = candImg.contains("artist-default-");
                                                String pCanonical = resolveArtistAlias(pName);
                                                boolean isVerified = !isDummy && isVerifiedArtist(pCanonical);
                                                String pNorm = pName.toLowerCase().replaceAll("[^a-z0-9]", "");
                                                String pCanonNorm = pCanonical.toLowerCase().replaceAll("[^a-z0-9]", "");
                                                if (isVerified && !seenArtists.containsKey(pCanonNorm)) {
                                                    String paId = pa.optString("id", "").trim();
                                                    String builtId = !paId.isEmpty() && paId.matches("^\\d+$")
                                                        ? "artist_" + paId + "__" + URLEncoder.encode(pCanonical, "UTF-8")
                                                        : "artist_" + URLEncoder.encode(pCanonical, "UTF-8") + "__" + URLEncoder.encode(pCanonical, "UTF-8");
                                                    JSONObject artObj = new JSONObject();
                                                    artObj.put("id", builtId);
                                                    artObj.put("name", pCanonical);
                                                    artObj.put("avatar", upgradeArtwork(candImg));
                                                    artObj.put("genre", item.optString("language", "Soundtrack"));
                                                    artObj.put("verified", true);
                                                    seenArtists.put(pName.toLowerCase(), artObj);
                                                    seenArtists.put(pNorm, artObj);
                                                    seenArtists.put(pCanonNorm, artObj);
                                                    artists.put(artObj);
                                                }
                                            }
                                        }
                                    }
                                    if (sb.length() > 0) {
                                        artist = sb.toString();
                                    }
                                }
                            }
                            if ("Unknown Artist".equals(artist)) {
                                artist = unescapeHtml(moreInfo.optString("music", item.optString("subtitle", "Unknown Artist")));
                            }
                        }

                        String artwork = upgradeArtwork(item.optString("image", ""));
                        String audioUrl = (directAudioUrl != null && !directAudioUrl.isEmpty())
                                ? directAudioUrl
                                : "/api/v1/tracks/online/" + trackId + "/stream";

                        if (directAudioUrl != null && !directAudioUrl.isEmpty()) {
                            streamUrlCache.put(trackId, directAudioUrl);
                            streamUrlCache.put(trackId + "_HIGH", directAudioUrl);
                            streamUrlCache.put(trackId + "_STANDARD", directAudioUrl.replace("_320.mp4", "_160.mp4"));
                        }

                        String primaryArtistName = extractPrimaryArtist(artist);
                        String canonicalPrimary = resolveArtistAlias(primaryArtistName);
                        String trackArtistId;
                        if (saavnArtistId != null && (canonicalPrimary.equalsIgnoreCase(saavnArtistOfficialName) || 
                                primaryArtistName.equalsIgnoreCase(saavnArtistOfficialName) || 
                                canonicalPrimary.toLowerCase().replaceAll("[^a-z0-9]", "").equals(canonicalQuery.toLowerCase().replaceAll("[^a-z0-9]", "")))) {
                            trackArtistId = "artist_" + saavnArtistId + "__" + URLEncoder.encode(saavnArtistOfficialName, "UTF-8");
                        } else {
                            trackArtistId = "artist_" + URLEncoder.encode(canonicalPrimary, "UTF-8") + "__" + URLEncoder.encode(canonicalPrimary, "UTF-8");
                        }

                        JSONObject tObj = new JSONObject();
                        tObj.put("id", trackId);
                        tObj.put("title", title);
                        tObj.put("artist", artist);
                        tObj.put("artistId", trackArtistId);
                        tObj.put("album", album);
                        tObj.put("duration", duration);
                        tObj.put("genre", item.optString("language", "Soundtrack"));
                        tObj.put("language", item.optString("language", ""));
                        tObj.put("bpm", 124);
                        tObj.put("accentColor", "#00f2fe");
                        tObj.put("artwork", artwork);
                        tObj.put("audioUrl", audioUrl);
                        tObj.put("playCount", item.optInt("play_count", 450000));
                        tObj.put("isOnline", true);
                        tObj.put("codec", "AAC");
                        tObj.put("bitrate", 320);
                        tObj.put("qualityTier", "HIGH");
                        tObj.put("year", item.optInt("year", 2024));

                        JSONArray trackVariants = new JSONArray();
                        JSONObject v320 = new JSONObject();
                        v320.put("id", trackId + "_high");
                        v320.put("trackId", trackId);
                        v320.put("qualityTier", "HIGH");
                        v320.put("codec", "AAC");
                        v320.put("bitrate", 320);
                        v320.put("sampleRate", 44100);
                        v320.put("mimeType", "audio/mp4");
                        v320.put("isLossless", false);
                        v320.put("isGenuineLossless", false);
                        v320.put("streamUrl", audioUrl.replace("_160.mp4", "_320.mp4").replace("_96.mp4", "_320.mp4"));
                        trackVariants.put(v320);

                        JSONObject v160 = new JSONObject();
                        v160.put("id", trackId + "_std");
                        v160.put("trackId", trackId);
                        v160.put("qualityTier", "STANDARD");
                        v160.put("codec", "AAC");
                        v160.put("bitrate", 160);
                        v160.put("sampleRate", 44100);
                        v160.put("mimeType", "audio/mp4");
                        v160.put("isLossless", false);
                        v160.put("isGenuineLossless", false);
                        v160.put("streamUrl", audioUrl.replace("_320.mp4", "_160.mp4").replace("_96.mp4", "_160.mp4"));
                        trackVariants.put(v160);

                        tObj.put("variants", trackVariants);

                        tracks.put(tObj);

                        // Extract album
                        String albKey = album.toLowerCase();
                        if (!seenAlbums.containsKey(albKey) && !"single".equals(albKey)) {
                            JSONObject albObj = new JSONObject();
                            String realAlbId = (moreInfo != null && moreInfo.has("album_id")) ? moreInfo.optString("album_id", "") : "";
                            if (realAlbId.isEmpty()) {
                                realAlbId = item.optString("albumid", "");
                            }
                            albObj.put("id", !realAlbId.isEmpty() ? "saavn_album_" + realAlbId : "album_" + URLEncoder.encode(album, "UTF-8"));
                            albObj.put("title", album);
                            albObj.put("artist", artist);
                            albObj.put("artwork", artwork);
                            albObj.put("year", item.optInt("year", 2024));
                            albObj.put("genre", item.optString("language", "Soundtrack"));
                            albObj.put("trackCount", 6);
                            seenAlbums.put(albKey, albObj);
                            albums.put(albObj);
                        }
                    }
                }
            }

            // 1b. Direct JioSaavn album search (upgrade placeholder stubs with real album ID & song count)
            List<String> albumQueries = new ArrayList<>();
            albumQueries.add(queryWithLang);
            if (hasOstIntent && !coreSearchQuery.equalsIgnoreCase(queryWithLang)) {
                albumQueries.add(coreSearchQuery);
                albumQueries.add(coreSearchQuery + " original background score");
            }
            for (String aq : albumQueries) {
                try {
                    String saavnSearchAlbUrl = "https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=" + URLEncoder.encode(aq, "UTF-8") + "&n=20&p=1";
                    String saavnAlbResp = httpGet(saavnSearchAlbUrl, 4500);
                    if (saavnAlbResp != null && !saavnAlbResp.isEmpty()) {
                        JSONObject saavnAlbJson = new JSONObject(saavnAlbResp);
                        JSONArray albResults = saavnAlbJson.optJSONArray("results");
                        if (albResults != null) {
                            for (int i = 0; i < albResults.length(); i++) {
                                JSONObject a = albResults.getJSONObject(i);
                                String aId = a.optString("id", "");
                                if (aId.isEmpty()) continue;
                                String aTitle = unescapeHtml(a.optString("title", a.optString("name", "")));
                                String albKey = aTitle.toLowerCase();
                                int y = 2024;
                                try { y = Integer.parseInt(a.optString("year", "2024")); } catch (Exception ignored) {}
                                int tCount = 6;
                                JSONObject mInfo = a.optJSONObject("more_info");
                                if (mInfo != null) {
                                    try { tCount = Integer.parseInt(mInfo.optString("song_count", "6")); } catch (Exception ignored) {}
                                }
                                if (!seenAlbums.containsKey(albKey)) {
                                    JSONObject albObj = new JSONObject();
                                    albObj.put("id", "saavn_album_" + aId);
                                    albObj.put("title", aTitle);
                                    albObj.put("artist", unescapeHtml(a.optString("subtitle", a.optString("primary_artists", "Soundtrack"))));
                                    albObj.put("artwork", upgradeArtwork(a.optString("image", "")));
                                    albObj.put("year", y);
                                    albObj.put("genre", a.optString("language", "Soundtrack"));
                                    albObj.put("trackCount", tCount);
                                    seenAlbums.put(albKey, albObj);
                                    albums.put(albObj);
                                } else {
                                    JSONObject existingAlb = seenAlbums.get(albKey);
                                    existingAlb.put("id", "saavn_album_" + aId);
                                    existingAlb.put("trackCount", tCount);
                                    existingAlb.put("year", y);
                                }
                            }
                        }
                    }
                } catch (Exception e) {
                    Log.w(TAG, "search.getAlbumResults in searchOnlineCatalog error: " + e.getMessage());
                }
            }

            // 1c. Hydrate top official matching multi-track album so every soundtrack/OST track is included
            try {
                String topSaavnAlbumId = null;
                int topAlbScore = 0;
                for (int i = 0; i < albums.length(); i++) {
                    JSONObject alb = albums.getJSONObject(i);
                    String aid = alb.optString("id", "");
                    if (!aid.startsWith("saavn_album_") || alb.optInt("trackCount", 0) < 3) continue;
                    int lex = computeAlbumLexicalScore(alb, coreQueryTokens, normCleanQ, normCoreQ, hasOstIntent);
                    if (hasOstIntent && textContainsOstCue(alb.optString("title", ""))) {
                        lex += 1200;
                    }
                    if (lex >= 1600 && lex > topAlbScore) {
                        topAlbScore = lex;
                        topSaavnAlbumId = aid;
                    }
                }
                if (topSaavnAlbumId != null) {
                    JSONObject albDet = getAlbumDetails(topSaavnAlbumId);
                    if (albDet != null) {
                        JSONArray albTracks = albDet.optJSONArray("tracks");
                        if (albTracks != null) {
                            for (int i = 0; i < albTracks.length(); i++) {
                                tracks.put(albTracks.getJSONObject(i));
                            }
                        }
                    }
                }
            } catch (Exception ignored) {}

            // Check if query already has a strong track or album match before deciding iTunes supplement
            boolean hasExactTrackOrAlbum = false;
            for (int i = 0; i < tracks.length(); i++) {
                String tTitleNorm = tracks.getJSONObject(i).optString("title", "").toLowerCase().replaceAll("[^a-z0-9]", "");
                if (tTitleNorm.equals(normCleanQ) || tTitleNorm.startsWith(normCleanQ)) {
                    hasExactTrackOrAlbum = true;
                    break;
                }
            }
            if (!hasExactTrackOrAlbum) {
                for (int i = 0; i < albums.length(); i++) {
                    String aTitleNorm = albums.getJSONObject(i).optString("title", "").toLowerCase().replaceAll("[^a-z0-9]", "");
                    if (aTitleNorm.equals(normCleanQ) || aTitleNorm.startsWith(normCleanQ)) {
                        hasExactTrackOrAlbum = true;
                        break;
                    }
                }
            }

            // 2. Supplement/Fallback with iTunes Songs & Albums for global/English or sparse results
            if (tracks.length() < 8 || albums.length() < 3 || !hasExactTrackOrAlbum) {
                try {
                    String itunesAlbUrl = "https://itunes.apple.com/search?term=" + URLEncoder.encode(cleanQuery, "UTF-8") + "&country=IN&entity=album&limit=8";
                    String itunesAlbResp = httpGet(itunesAlbUrl, 4000);
                    if (itunesAlbResp != null && !itunesAlbResp.isEmpty()) {
                        JSONObject itAlbJson = new JSONObject(itunesAlbResp);
                        JSONArray itAlbResults = itAlbJson.optJSONArray("results");
                        if (itAlbResults != null) {
                            for (int i = 0; i < itAlbResults.length(); i++) {
                                JSONObject item = itAlbResults.getJSONObject(i);
                                long colId = item.optLong("collectionId", 0);
                                if (colId == 0) continue;
                                String aTitle = item.optString("collectionName", "");
                                String albKey = aTitle.toLowerCase();
                                if (aTitle.isEmpty() || seenAlbums.containsKey(albKey)) continue;
                                int y = 2024;
                                String relDate = item.optString("releaseDate", "");
                                if (relDate.length() >= 4) {
                                    try { y = Integer.parseInt(relDate.substring(0, 4)); } catch (Exception ignored) {}
                                }
                                JSONObject albObj = new JSONObject();
                                albObj.put("id", "itunes_album_" + colId);
                                albObj.put("title", aTitle);
                                albObj.put("artist", item.optString("artistName", "Artist"));
                                albObj.put("artwork", upgradeArtwork(item.optString("artworkUrl100", "")));
                                albObj.put("year", y);
                                albObj.put("genre", item.optString("primaryGenreName", "Pop"));
                                albObj.put("trackCount", item.optInt("trackCount", 8));
                                seenAlbums.put(albKey, albObj);
                                albums.put(albObj);
                            }
                        }
                    }
                } catch (Exception ignored) {}

                String itunesUrl = "https://itunes.apple.com/search?term=" + URLEncoder.encode(cleanQuery, "UTF-8") + "&country=IN&entity=song&limit=" + Math.min(limit, 15);
                String itunesResp = httpGet(itunesUrl, 4500);
                if (itunesResp != null && !itunesResp.isEmpty()) {
                    JSONObject itJson = new JSONObject(itunesResp);
                    JSONArray results = itJson.optJSONArray("results");
                    if (results != null) {
                        for (int i = 0; i < results.length(); i++) {
                            JSONObject item = results.getJSONObject(i);
                            long trackIdNum = item.optLong("trackId", 0);
                            if (trackIdNum == 0) continue;
                            String trackId = "itunes_" + trackIdNum;
                            String title = item.optString("trackName", "Untitled Track");
                            String artist = item.optString("artistName", "Unknown Artist");
                            String album = item.optString("collectionName", "Soundtrack Single");
                            int duration = item.optInt("trackTimeMillis", 180000) / 1000;
                            String artwork = upgradeArtwork(item.optString("artworkUrl100", ""));
                            String audioUrl = "/api/v1/tracks/online/" + trackId + "/stream";

                            String pItunesArtist = extractPrimaryArtist(artist);
                            if (!isCompoundArtistName(pItunesArtist)) {
                                String pItunesCanon = resolveArtistAlias(pItunesArtist);
                                String itCanonNorm = pItunesCanon.toLowerCase().replaceAll("[^a-z0-9]", "");
                                if (isVerifiedArtist(pItunesCanon) && !seenArtists.containsKey(itCanonNorm)) {
                                    JSONObject artObj = new JSONObject();
                                    artObj.put("id", "artist_" + URLEncoder.encode(pItunesCanon, "UTF-8") + "__" + URLEncoder.encode(pItunesCanon, "UTF-8"));
                                    artObj.put("name", pItunesCanon);
                                    artObj.put("avatar", artwork);
                                    artObj.put("genre", item.optString("primaryGenreName", "Pop"));
                                    artObj.put("verified", true);
                                    seenArtists.put(itCanonNorm, artObj);
                                    artists.put(artObj);
                                }
                            }
                            JSONObject tObj = new JSONObject();
                            tObj.put("id", trackId);
                            tObj.put("title", title);
                            tObj.put("artist", artist);
                            tObj.put("artistId", "artist_" + URLEncoder.encode(pItunesArtist, "UTF-8") + "__" + URLEncoder.encode(pItunesArtist, "UTF-8"));
                            tObj.put("album", album);
                            tObj.put("duration", duration);
                            tObj.put("genre", item.optString("primaryGenreName", "Pop"));
                            tObj.put("bpm", 120);
                            tObj.put("accentColor", "#8b5cf6");
                            tObj.put("artwork", artwork);
                            tObj.put("audioUrl", audioUrl);
                            tObj.put("playCount", 250000);
                            tObj.put("isOnline", true);
                            tObj.put("codec", "AAC");
                            tObj.put("bitrate", 256);
                            tObj.put("qualityTier", "STANDARD");
                            tObj.put("year", 2024);

                            tracks.put(tObj);
                        }
                    }
                }
            }

            // 3. Fallback to Audius open network if fewer than 3 tracks
            if (tracks.length() < 3) {
                String audiusUrl = "https://discoveryprovider.audius.co/v1/tracks/search?query=" + URLEncoder.encode(cleanQuery, "UTF-8") + "&app_name=AURA";
                String audiusResp = httpGet(audiusUrl, 4500);
                if (audiusResp != null && !audiusResp.isEmpty()) {
                    JSONObject audJson = new JSONObject(audiusResp);
                    JSONArray aData = audJson.optJSONArray("data");
                    if (aData != null) {
                        for (int i = 0; i < Math.min(aData.length(), limit); i++) {
                            JSONObject item = aData.getJSONObject(i);
                            String rawId = item.optString("id", "");
                            if (rawId.isEmpty()) {
                                long tId = item.optLong("track_id", 0);
                                if (tId > 0) rawId = String.valueOf(tId);
                            }
                            if (rawId.isEmpty()) continue;
                            String trackId = "audius_" + rawId;
                            String title = item.optString("title", "Untitled Track");
                            JSONObject user = item.optJSONObject("user");
                            String artist = user != null ? user.optString("name", "Unknown Artist") : "Unknown Artist";
                            String album = item.optString("title", "Audius Single");
                            int duration = item.optInt("duration", 180);
                            JSONObject artworkObj = item.optJSONObject("artwork");
                            String artwork = "";
                            if (artworkObj != null) {
                                artwork = artworkObj.optString("480x480", artworkObj.optString("1000x1000", artworkObj.optString("150x150", "")));
                            }
                            String audioUrl = "/api/v1/tracks/online/" + trackId + "/stream";

                            String pAudiusArtist = extractPrimaryArtist(artist);
                            JSONObject tObj = new JSONObject();
                            tObj.put("id", trackId);
                            tObj.put("title", title);
                            tObj.put("artist", artist);
                            tObj.put("artistId", "artist_" + URLEncoder.encode(pAudiusArtist, "UTF-8") + "__" + URLEncoder.encode(pAudiusArtist, "UTF-8"));
                            tObj.put("album", album);
                            tObj.put("duration", duration);
                            tObj.put("genre", item.optString("genre", "Electronic"));
                            tObj.put("bpm", item.optInt("bpm", 120));
                            tObj.put("accentColor", "#cc0df8");
                            tObj.put("artwork", artwork);
                            tObj.put("audioUrl", audioUrl);
                            tObj.put("playCount", item.optInt("play_count", 50000));
                            tObj.put("isOnline", true);
                            tObj.put("codec", "MP3");
                            tObj.put("bitrate", 320);
                            tObj.put("qualityTier", "HIGH");
                            tObj.put("year", 2024);

                            tracks.put(tObj);
                        }
                    }
                }
            }

            // Filter, canonicalize, and keep strictly one verified profile per artist
            Map<String, JSONObject> bestByCanon = new java.util.LinkedHashMap<>();
            for (int a = 0; a < artists.length(); a++) {
                JSONObject artItem = artists.getJSONObject(a);
                String artName = artItem.optString("name", "");
                if (isCompoundArtistName(artName)) continue;
                String artLower = artName.toLowerCase();
                if (artLower.matches(".*\\b(fan|fans|status|remix|remixes|club|dj|mashup|edit|slowed|reverb|cover|tribute|parody|lyrics|bgm|loop|leaks|unofficial|mix|beats|whatsapp|shorts|reels)\\b.*")) {
                    continue;
                }
                if (!artItem.optBoolean("verified", false) && !isVerifiedArtist(artName)) {
                    continue;
                }
                String canonName = resolveArtistAlias(artName);
                String canonKey = canonName.toLowerCase().replaceAll("[^a-z0-9]", "");
                if (canonKey.isEmpty()) continue;
                artItem.put("name", canonName);
                artItem.put("verified", true);
                JSONObject existing = bestByCanon.get(canonKey);
                if (existing == null) {
                    bestByCanon.put(canonKey, artItem);
                } else {
                    boolean newHasNum = artItem.optString("id", "").matches(".*_\\d{3,}__.*");
                    boolean oldHasNum = existing.optString("id", "").matches(".*_\\d{3,}__.*");
                    int newFans = artItem.optInt("fanCount", 0);
                    int oldFans = existing.optInt("fanCount", 0);
                    if ((newHasNum && !oldHasNum) || (newHasNum == oldHasNum && newFans > oldFans)) {
                        bestByCanon.put(canonKey, artItem);
                    }
                }
            }
            List<JSONObject> artList = new ArrayList<>(bestByCanon.values());
            final String normQ = cleanQuery.toLowerCase().replaceAll("[^a-z0-9]", "");
            final String normCanonical = canonicalQuery.toLowerCase().replaceAll("[^a-z0-9]", "");
            Collections.sort(artList, (o1, o2) -> {
                String n1 = o1.optString("name", "").toLowerCase().replaceAll("[^a-z0-9]", "");
                String n2 = o2.optString("name", "").toLowerCase().replaceAll("[^a-z0-9]", "");
                int hasNum1 = o1.optString("id", "").matches(".*_\\d{3,}__.*") ? 2000 : 0;
                int hasNum2 = o2.optString("id", "").matches(".*_\\d{3,}__.*") ? 2000 : 0;
                int fan1 = o1.optInt("fanCount", 0) > 0 ? 500 : 0;
                int fan2 = o2.optInt("fanCount", 0) > 0 ? 500 : 0;
                int score1 = ((n1.equals(normCanonical) || n1.equals(normQ)) ? 1000 : ((n1.startsWith(normCanonical) || n1.startsWith(normQ)) ? 500 : ((n1.contains(normCanonical) || n1.contains(normQ)) ? 200 : 0))) + hasNum1 + fan1;
                int score2 = ((n2.equals(normCanonical) || n2.equals(normQ)) ? 1000 : ((n2.startsWith(normCanonical) || n2.startsWith(normQ)) ? 500 : ((n2.contains(normCanonical) || n2.contains(normQ)) ? 200 : 0))) + hasNum2 + fan2;
                return Integer.compare(score2, score1);
            });
            JSONArray sortedArtists = new JSONArray();
            for (JSONObject artItem : artList) {
                sortedArtists.put(artItem);
            }

            // Rank & filter albums strictly by word-boundary token relevance + OST/BGM intent
            List<JSONObject> albList = new ArrayList<>();
            List<JSONObject> exactAlbList = new ArrayList<>();
            List<JSONObject> strongAlbList = new ArrayList<>();
            List<JSONObject> weakAlbList = new ArrayList<>();
            final boolean ostIntentFinal = hasOstIntent;
            for (int i = 0; i < albums.length(); i++) {
                JSONObject alb = albums.getJSONObject(i);
                int lex = computeAlbumLexicalScore(alb, coreQueryTokens, normQ, normCoreQ, ostIntentFinal);
                if (lex >= 1200) {
                    exactAlbList.add(alb);
                } else if (lex >= 400) {
                    strongAlbList.add(alb);
                } else if (lex > 0) {
                    weakAlbList.add(alb);
                }
                albList.add(alb);
            }
            List<JSONObject> chosenAlbums = !exactAlbList.isEmpty() ? exactAlbList : (!strongAlbList.isEmpty() ? strongAlbList : (!weakAlbList.isEmpty() ? weakAlbList : albList));
            Collections.sort(chosenAlbums, (a1, a2) -> {
                int s1 = computeAlbumLexicalScore(a1, coreQueryTokens, normQ, normCoreQ, ostIntentFinal)
                    + (ostIntentFinal && textContainsOstCue(a1.optString("title", "")) ? 1200 : 0)
                    + (a1.optInt("trackCount", 1) >= 3 ? 250 : 0)
                    + (a1.optString("id", "").startsWith("saavn_album_") || a1.optString("id", "").startsWith("itunes_album_") ? 120 : 0);
                int s2 = computeAlbumLexicalScore(a2, coreQueryTokens, normQ, normCoreQ, ostIntentFinal)
                    + (ostIntentFinal && textContainsOstCue(a2.optString("title", "")) ? 1200 : 0)
                    + (a2.optInt("trackCount", 1) >= 3 ? 250 : 0)
                    + (a2.optString("id", "").startsWith("saavn_album_") || a2.optString("id", "").startsWith("itunes_album_") ? 120 : 0);
                return Integer.compare(s2, s1);
            });
            JSONArray sortedAlbums = new JSONArray();
            for (JSONObject albItem : chosenAlbums) {
                sortedAlbums.put(albItem);
            }

            // Rank and deduplicate tracks by canonical core title + primary artist so duplicate single/dubbed issues don't bury new OST tracks
            final String langFilter = (language != null && !language.isEmpty() && !"All".equalsIgnoreCase(language)) ? language.trim().toLowerCase() : "";
            Map<String, JSONObject> dedupedTracksMap = new java.util.LinkedHashMap<>();
            for (int i = 0; i < tracks.length(); i++) {
                JSONObject tr = tracks.getJSONObject(i);
                String tKey = extractCoreTrackKey(tr.optString("title", ""), extractPrimaryArtist(tr.optString("artist", "")));
                JSONObject existing = dedupedTracksMap.get(tKey);
                if (existing == null) {
                    dedupedTracksMap.put(tKey, tr);
                } else {
                    boolean newIsSaavn = tr.optString("id", "").startsWith("saavn_");
                    boolean oldIsSaavn = existing.optString("id", "").startsWith("saavn_");
                    boolean newMatchesLang = !langFilter.isEmpty() && langFilter.equals(tr.optString("language", "").toLowerCase());
                    boolean oldMatchesLang = !langFilter.isEmpty() && langFilter.equals(existing.optString("language", "").toLowerCase());
                    int newPlays = tr.optInt("playCount", 0);
                    int oldPlays = existing.optInt("playCount", 0);
                    if ((newMatchesLang && !oldMatchesLang)
                            || (newMatchesLang == oldMatchesLang && ((newIsSaavn && !oldIsSaavn) || (newIsSaavn == oldIsSaavn && newPlays > oldPlays)))) {
                        dedupedTracksMap.put(tKey, tr);
                    }
                }
            }
            List<JSONObject> trkList = new ArrayList<>(dedupedTracksMap.values());
            List<JSONObject> exactTracks = new ArrayList<>();
            List<JSONObject> strongTracks = new ArrayList<>();
            List<JSONObject> weakTracks = new ArrayList<>();
            for (JSONObject tr : trkList) {
                int lex = computeTrackLexicalScore(tr, coreQueryTokens, normQ, normCoreQ);
                if (lex >= 1200) {
                    exactTracks.add(tr);
                } else if (lex >= 400) {
                    strongTracks.add(tr);
                } else if (lex > 0) {
                    weakTracks.add(tr);
                }
            }
            List<JSONObject> chosenTracks = !exactTracks.isEmpty() ? exactTracks : (!strongTracks.isEmpty() ? strongTracks : (!weakTracks.isEmpty() ? weakTracks : trkList));
            Collections.sort(chosenTracks, (t1, t2) -> {
                int sc1 = computeTrackLexicalScore(t1, coreQueryTokens, normQ, normCoreQ)
                    + (ostIntentFinal && (textContainsOstCue(t1.optString("title", "")) || textContainsOstCue(t1.optString("album", ""))) ? 1100 : 0)
                    + (t1.optString("id", "").startsWith("saavn_") ? 220 : 0)
                    + (t1.optInt("year", 2020) >= 2025 ? 60 : 0)
                    + (!langFilter.isEmpty() && langFilter.equals(t1.optString("language", "").toLowerCase()) ? 500 : 0);
                int sc2 = computeTrackLexicalScore(t2, coreQueryTokens, normQ, normCoreQ)
                    + (ostIntentFinal && (textContainsOstCue(t2.optString("title", "")) || textContainsOstCue(t2.optString("album", ""))) ? 1100 : 0)
                    + (t2.optString("id", "").startsWith("saavn_") ? 220 : 0)
                    + (t2.optInt("year", 2020) >= 2025 ? 60 : 0)
                    + (!langFilter.isEmpty() && langFilter.equals(t2.optString("language", "").toLowerCase()) ? 500 : 0);
                return Integer.compare(sc2, sc1);
            });
            JSONArray sortedTracks = new JSONArray();
            int finalLimit = Math.max(limit, 45);
            for (int i = 0; i < Math.min(chosenTracks.size(), finalLimit); i++) {
                sortedTracks.put(chosenTracks.get(i));
            }

            bundle.put("tracks", sortedTracks);
            bundle.put("artists", sortedArtists);
            bundle.put("albums", sortedAlbums);
        } catch (Exception e) {
            Log.e(TAG, "searchOnlineCatalog error: " + e.getMessage(), e);
        }
        return bundle;
    }

    private String extractCoreTrackKey(String title, String primaryArtist) {
        String cleanTitle = (title == null ? "" : title)
            .replaceAll("(?i)\\(\\s*from\\s*[\"'][^\"']*[\"']\\s*\\)", "")
            .replaceAll("(?i)\\[\\s*from\\s*[\"'][^\"']*[\"']\\s*\\]", "")
            .replaceAll("(?i)-\\s*(tamil|telugu|hindi|malayalam|kannada|single)\\b", "")
            .toLowerCase()
            .replaceAll("[^a-z0-9]", "");
        String cleanArt = (primaryArtist == null ? "" : primaryArtist).toLowerCase().replaceAll("[^a-z0-9]", "");
        return cleanTitle + "_" + cleanArt;
    }

    private JSONObject getOnlineSuggestions(String query) {
        JSONObject out = new JSONObject();
        JSONArray queries = new JSONArray();
        JSONArray songs = new JSONArray();
        JSONArray albums = new JSONArray();
        JSONArray artists = new JSONArray();
        try {
            if (query != null && !query.trim().isEmpty()) {
                String cleanQ = query.trim();
                String encoded = URLEncoder.encode(cleanQ, "UTF-8");
                String acUrl = "https://www.jiosaavn.com/api.php?__call=autocomplete.get&_format=json&_marker=0&cc=in&includeMetaTags=1&query=" + encoded;
                String resp = httpGet(acUrl, 2800);
                if (resp != null && !resp.isEmpty()) {
                    JSONObject json = new JSONObject(resp);
                    Set<String> seenQueries = new java.util.LinkedHashSet<>();

                    JSONObject topQ = json.optJSONObject("topquery");
                    if (topQ != null && topQ.optJSONArray("data") != null) {
                        JSONArray topArr = topQ.optJSONArray("data");
                        for (int i = 0; i < topArr.length(); i++) {
                            String t = unescapeHtml(topArr.getJSONObject(i).optString("title", "")).trim();
                            if (!t.isEmpty() && seenQueries.add(t.toLowerCase())) {
                                queries.put(t);
                            }
                        }
                    }

                    JSONObject sObj = json.optJSONObject("songs");
                    if (sObj != null && sObj.optJSONArray("data") != null) {
                        JSONArray sArr = sObj.optJSONArray("data");
                        for (int i = 0; i < Math.min(sArr.length(), 6); i++) {
                            JSONObject item = sArr.getJSONObject(i);
                            String sId = item.optString("id", "");
                            if (sId.isEmpty()) continue;
                            String sTitle = unescapeHtml(item.optString("title", "")).trim();
                            JSONObject more = item.optJSONObject("more_info");
                            String sArtist = more != null ? unescapeHtml(more.optString("primary_artists", more.optString("singers", ""))).trim() : "";
                            if (sArtist.isEmpty()) {
                                String desc = unescapeHtml(item.optString("description", ""));
                                if (desc.contains("·")) {
                                    String[] parts = desc.split("·");
                                    sArtist = parts[parts.length - 1].trim();
                                } else {
                                    sArtist = "Artist";
                                }
                            }
                            JSONObject t = new JSONObject();
                            t.put("id", "saavn_" + sId);
                            t.put("title", sTitle);
                            t.put("artist", sArtist);
                            t.put("album", more != null ? unescapeHtml(more.optString("album", "Single")) : "Single");
                            t.put("artwork", upgradeArtwork(item.optString("image", "")));
                            t.put("audioUrl", "/api/v1/tracks/online/saavn_" + sId + "/stream");
                            t.put("duration", 210);
                            t.put("isOnline", true);
                            songs.put(t);
                            if (!sTitle.isEmpty() && seenQueries.add(sTitle.toLowerCase())) {
                                queries.put(sTitle);
                            }
                        }
                    }

                    JSONObject aObj = json.optJSONObject("albums");
                    if (aObj != null && aObj.optJSONArray("data") != null) {
                        JSONArray aArr = aObj.optJSONArray("data");
                        for (int i = 0; i < Math.min(aArr.length(), 5); i++) {
                            JSONObject item = aArr.getJSONObject(i);
                            String aId = item.optString("id", "");
                            if (aId.isEmpty()) continue;
                            String aTitle = unescapeHtml(item.optString("title", "")).trim();
                            String aArtist = unescapeHtml(item.optString("music", "Soundtrack")).trim();
                            JSONObject a = new JSONObject();
                            a.put("id", "saavn_album_" + aId);
                            a.put("title", aTitle);
                            a.put("artist", aArtist);
                            a.put("artwork", upgradeArtwork(item.optString("image", "")));
                            a.put("year", item.optInt("year", 2025));
                            albums.put(a);
                            if (!aTitle.isEmpty() && seenQueries.add(aTitle.toLowerCase())) {
                                queries.put(aTitle);
                            }
                        }
                    }

                    JSONObject arObj = json.optJSONObject("artists");
                    if (arObj != null && arObj.optJSONArray("data") != null) {
                        JSONArray arArr = arObj.optJSONArray("data");
                        for (int i = 0; i < Math.min(arArr.length(), 4); i++) {
                            JSONObject item = arArr.getJSONObject(i);
                            String arId = item.optString("id", "");
                            String arName = unescapeHtml(item.optString("title", "")).trim();
                            if (arId.isEmpty() || arName.isEmpty() || isCompoundArtistName(arName)) continue;
                            String canon = resolveArtistAlias(arName);
                            JSONObject ar = new JSONObject();
                            ar.put("id", "artist_" + arId + "__" + URLEncoder.encode(canon, "UTF-8"));
                            ar.put("name", canon);
                            ar.put("avatar", upgradeArtwork(item.optString("image", "")));
                            ar.put("verified", isVerifiedArtist(canon));
                            artists.put(ar);
                            if (seenQueries.add(canon.toLowerCase())) {
                                queries.put(canon);
                            }
                        }
                    }
                }
            }
            out.put("queries", queries);
            out.put("songs", songs);
            out.put("albums", albums);
            out.put("artists", artists);
        } catch (Exception e) {
            Log.w(TAG, "getOnlineSuggestions error: " + e.getMessage());
        }
        return out;
    }

    private JSONArray getOnlineTrending(String languageOrGenre, int limit) {
        String langKey = (languageOrGenre != null && !languageOrGenre.trim().isEmpty()) ? languageOrGenre.trim().toLowerCase() : "all";
        String cacheKey = langKey + "_" + limit;
        TrendingCacheEntry cachedEntry = trendingCache.get(cacheKey);
        if (cachedEntry != null && (System.currentTimeMillis() - cachedEntry.timestampMs) < TRENDING_CACHE_TTL_MS) {
            try {
                return new JSONArray(cachedEntry.jsonArrayStr);
            } catch (Exception ignored) {}
        }

        String searchTerm = "trending hits";
        if ("Tamil".equalsIgnoreCase(languageOrGenre)) {
            searchTerm = "top trending tamil hits latest";
        } else if ("Hindi".equalsIgnoreCase(languageOrGenre)) {
            searchTerm = "top trending bollywood hindi hits";
        } else if ("Telugu".equalsIgnoreCase(languageOrGenre)) {
            searchTerm = "telugu hits rrr pushpa thaman dsp";
        } else if ("Punjabi".equalsIgnoreCase(languageOrGenre)) {
            searchTerm = "punjabi hits sidhu moosewala diljit";
        } else if ("Malayalam".equalsIgnoreCase(languageOrGenre)) {
            searchTerm = "malayalam hits sushin shyam";
        } else if ("Kannada".equalsIgnoreCase(languageOrGenre)) {
            searchTerm = "kannada hits kgf charlie ravi basrur";
        } else if ("English".equalsIgnoreCase(languageOrGenre)) {
            searchTerm = "billboard hot hits the weeknd";
        }

        JSONObject bundle = searchOnlineCatalog(searchTerm, languageOrGenre, limit);
        JSONArray tracks = bundle.optJSONArray("tracks");
        if (tracks != null && tracks.length() > 0) {
            trendingCache.put(cacheKey, new TrendingCacheEntry(tracks.toString(), System.currentTimeMillis()));
            return tracks;
        }
        if (cachedEntry != null) {
            try {
                return new JSONArray(cachedEntry.jsonArrayStr);
            } catch (Exception ignored) {}
        }
        // Fallback to local SQLite tracks if offline
        return dbHelper.getAllTracks(null);
    }

    private String resolveStreamUrl(String trackId) {
        return resolveStreamUrl(trackId, "HIGH", null, null);
    }

    private String resolveStreamUrl(String trackId, String tier) {
        return resolveStreamUrl(trackId, tier, null, null);
    }

    private String resolveStreamUrl(String trackId, String tier, String qTitle, String qArtist) {
        String effectiveTier = (tier != null && !tier.isEmpty()) ? tier.toUpperCase() : "HIGH";
        String cacheKey = trackId + "_" + effectiveTier;
        // 1. Check cache (only accept full streams, not 30-second previews)
        if (streamUrlCache.containsKey(cacheKey)) {
            String cached = streamUrlCache.get(cacheKey);
            if (cached != null && !cached.isEmpty() && !cached.contains("apple.com") && !cached.contains("itunes-assets")) {
                return cached;
            }
        }
        if (streamUrlCache.containsKey(trackId)) {
            String cached = streamUrlCache.get(trackId);
            if (cached != null && !cached.isEmpty() && !cached.contains("apple.com") && !cached.contains("itunes-assets")) {
                String targetSuffix = "LOW".equalsIgnoreCase(effectiveTier)
                        ? "_96.mp4"
                        : ("STANDARD".equalsIgnoreCase(effectiveTier) ? "_160.mp4" : "_320.mp4");
                String adapted = cached.replace("_160.mp4", targetSuffix).replace("_320.mp4", targetSuffix).replace("_96.mp4", targetSuffix);
                streamUrlCache.put(cacheKey, adapted);
                return adapted;
            }
        }

        // 2. Saavn track
        if (trackId.startsWith("saavn_")) {
            String cleanId = trackId.substring("saavn_".length());
            String detUrl = "https://www.jiosaavn.com/api.php?__call=song.getDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&pids=" + cleanId;
            String detResp = httpGet(detUrl, 4500);
            if (detResp != null && !detResp.isEmpty()) {
                try {
                    JSONObject detJson = new JSONObject(detResp);
                    JSONObject song = null;
                    JSONArray songs = detJson.optJSONArray("songs");
                    if (songs != null && songs.length() > 0) {
                        song = songs.getJSONObject(0);
                    } else if (detJson.has(cleanId)) {
                        song = detJson.optJSONObject(cleanId);
                    }
                    if (song != null) {
                        JSONObject moreInfo = song.optJSONObject("more_info");
                        if (moreInfo != null) {
                            String encUrl = moreInfo.optString("encrypted_media_url", "");
                            String dec = decryptSaavnMediaUrl(encUrl, effectiveTier);
                            if (dec != null && !dec.isEmpty()) {
                                streamUrlCache.put(cacheKey, dec);
                                streamUrlCache.put(trackId, dec);
                                return dec;
                            }
                        }
                    }
                } catch (Exception e) {
                    Log.w(TAG, "Error resolving Saavn song details: " + e.getMessage());
                }
            }

            // Secondary fallback: search JioSaavn by track title if details by ID failed
            JSONObject localTrack = dbHelper.getTrackById(trackId);
            if (localTrack != null) {
                String title = localTrack.optString("title", "");
                String artist = localTrack.optString("artist", "");
                if (!title.isEmpty()) {
                    String fullStream = searchAndDecryptSaavn(title, artist, effectiveTier);
                    if (fullStream != null && fullStream.startsWith("http")) {
                        streamUrlCache.put(cacheKey, fullStream);
                        streamUrlCache.put(trackId, fullStream);
                        return fullStream;
                    }
                }
            }
        }

        // 3. iTunes track — Cross-resolve to full-length stream via JioSaavn catalog
        if (trackId.startsWith("itunes_")) {
            String cleanId = trackId.substring("itunes_".length());
            String lookupUrl = "https://itunes.apple.com/lookup?id=" + cleanId;
            String lookupResp = httpGet(lookupUrl, 4500);
            if (lookupResp != null && !lookupResp.isEmpty()) {
                try {
                    JSONObject lJson = new JSONObject(lookupResp);
                    JSONArray results = lJson.optJSONArray("results");
                    if (results != null && results.length() > 0) {
                        JSONObject item = results.getJSONObject(0);
                        String previewUrl = item.optString("previewUrl", "");
                        String trackName = unescapeHtml(item.optString("trackName", ""));
                        String artistName = unescapeHtml(item.optString("artistName", ""));

                        // Cross-resolve to full-length audio stream via JioSaavn
                        if (!trackName.isEmpty()) {
                            String fullDecrypted = searchAndDecryptSaavn(trackName, artistName, effectiveTier);
                            if (fullDecrypted != null && fullDecrypted.startsWith("http")) {
                                Log.i(TAG, "Successfully cross-resolved iTunes track '" + trackName + "' to full-length stream: " + fullDecrypted);
                                streamUrlCache.put(cacheKey, fullDecrypted);
                                streamUrlCache.put(trackId, fullDecrypted);
                                return fullDecrypted;
                            }

                            // Secondary cross-resolve via Audius open network
                            String audiusStream = searchAudiusStream(trackName, artistName);
                            if (audiusStream != null && audiusStream.startsWith("http")) {
                                Log.i(TAG, "Successfully cross-resolved iTunes track '" + trackName + "' to Audius stream: " + audiusStream);
                                streamUrlCache.put(cacheKey, audiusStream);
                                streamUrlCache.put(trackId, audiusStream);
                                return audiusStream;
                            }
                        }

                        // Legitimate fallback: preview only if no full-length audio source exists
                        if (!previewUrl.isEmpty()) {
                            Log.w(TAG, "No full-length source found for '" + trackName + "', falling back to preview");
                            streamUrlCache.put(cacheKey, previewUrl);
                            return previewUrl;
                        }
                    }
                } catch (Exception e) {
                    Log.w(TAG, "Error resolving iTunes track: " + e.getMessage());
                }
            }
        }

        // 4. Audius track — Direct resolution via Audius Discovery Network (320kbps MP3)
        if (trackId.startsWith("audius_")) {
            String cleanId = trackId.substring("audius_".length());
            String audiusStreamUrl = "https://discoveryprovider.audius.co/v1/tracks/" + cleanId + "/stream?app_name=AURA";
            streamUrlCache.put(cacheKey, audiusStreamUrl);
            streamUrlCache.put(trackId, audiusStreamUrl);
            Log.i(TAG, "Direct Audius stream URL resolved: " + audiusStreamUrl);
            return audiusStreamUrl;
        }

        // 5. Query parameters fallback (for imported tracks or on-the-fly resolution)
        if (qTitle != null && !qTitle.trim().isEmpty()) {
            String cleanTitle = unescapeHtml(qTitle.trim());
            String cleanArtist = qArtist != null ? unescapeHtml(qArtist.trim()) : "";
            String fullStream = searchAndDecryptSaavn(cleanTitle, cleanArtist, effectiveTier);
            if (fullStream != null && fullStream.startsWith("http")) {
                streamUrlCache.put(cacheKey, fullStream);
                streamUrlCache.put(trackId, fullStream);
                return fullStream;
            }
            String audiusStream = searchAudiusStream(cleanTitle, cleanArtist);
            if (audiusStream != null && audiusStream.startsWith("http")) {
                streamUrlCache.put(cacheKey, audiusStream);
                streamUrlCache.put(trackId, audiusStream);
                return audiusStream;
            }
        }

        // 6. Local SQLite track / Imported track in database
        JSONObject t = dbHelper.getTrackById(trackId);
        if (t != null) {
            String aUrl = t.optString("audioUrl", "");
            if (aUrl != null && !aUrl.isEmpty() && !aUrl.startsWith("/api/")) {
                return aUrl;
            }
            String title = t.optString("title", "");
            String artist = t.optString("artist", "");
            if (!title.isEmpty()) {
                String fullStream = searchAndDecryptSaavn(title, artist, effectiveTier);
                if (fullStream != null && fullStream.startsWith("http")) {
                    streamUrlCache.put(cacheKey, fullStream);
                    streamUrlCache.put(trackId, fullStream);
                    return fullStream;
                }
                String audiusStream = searchAudiusStream(title, artist);
                if (audiusStream != null && audiusStream.startsWith("http")) {
                    streamUrlCache.put(cacheKey, audiusStream);
                    streamUrlCache.put(trackId, audiusStream);
                    return audiusStream;
                }
            }
        }

        // Fallback valid audio
        return "https://actions.google.com/sounds/v1/weather/thunderstorm.ogg";
    }

    private String searchAndDecryptSaavn(String title, String artist, String tier) {
        try {
            String cleanTitle = cleanTrackTitle(title);
            String primaryArtist = extractPrimaryArtist(artist);
            if (!cleanTitle.isEmpty()) {
                // 1. Try search with clean title and primary artist
                String query = URLEncoder.encode(cleanTitle + " " + primaryArtist, "UTF-8");
                String searchUrl = "https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=" + query + "&n=3&p=1";
                String resp = httpGet(searchUrl, 4500);
                if (resp != null && !resp.isEmpty()) {
                    JSONObject json = new JSONObject(resp);
                    JSONArray results = json.optJSONArray("results");
                    if (results != null && results.length() > 0) {
                        for (int i = 0; i < results.length(); i++) {
                            JSONObject item = results.getJSONObject(i);
                            JSONObject moreInfo = item.optJSONObject("more_info");
                            if (moreInfo != null) {
                                String encUrl = moreInfo.optString("encrypted_media_url", "");
                                if (!encUrl.isEmpty()) {
                                    String dec = decryptSaavnMediaUrl(encUrl, tier);
                                    if (dec != null && dec.startsWith("http")) {
                                        return dec;
                                    }
                                }
                            }
                        }
                    }
                }

                // 2. Retry with just cleanTitle if title + artist returned 0
                String titleQuery = URLEncoder.encode(cleanTitle, "UTF-8");
                String titleUrl = "https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=" + titleQuery + "&n=3&p=1";
                String tResp = httpGet(titleUrl, 4500);
                if (tResp != null && !tResp.isEmpty()) {
                    JSONObject tJson = new JSONObject(tResp);
                    JSONArray tResults = tJson.optJSONArray("results");
                    if (tResults != null && tResults.length() > 0) {
                        for (int i = 0; i < tResults.length(); i++) {
                            JSONObject item = tResults.getJSONObject(i);
                            JSONObject moreInfo = item.optJSONObject("more_info");
                            if (moreInfo != null) {
                                String encUrl = moreInfo.optString("encrypted_media_url", "");
                                if (!encUrl.isEmpty()) {
                                    String dec = decryptSaavnMediaUrl(encUrl, tier);
                                    if (dec != null && dec.startsWith("http")) {
                                        return dec;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "searchAndDecryptSaavn error: " + e.getMessage());
        }
        return null;
    }

    private String searchAudiusStream(String title, String artist) {
        try {
            String cleanTitle = cleanTrackTitle(title);
            String primaryArtist = extractPrimaryArtist(artist);
            String queryStr = (cleanTitle + " " + primaryArtist).trim();
            if (queryStr.isEmpty()) return null;

            String query = URLEncoder.encode(queryStr, "UTF-8");
            String searchUrl = "https://discoveryprovider.audius.co/v1/tracks/search?query=" + query + "&app_name=AURA";
            String resp = httpGet(searchUrl, 4500);
            if (resp != null && !resp.isEmpty()) {
                JSONObject json = new JSONObject(resp);
                JSONArray data = json.optJSONArray("data");
                if (data != null && data.length() > 0) {
                    JSONObject first = data.getJSONObject(0);
                    String id = first.optString("id", "");
                    if (id.isEmpty()) {
                        long trackId = first.optLong("track_id", 0);
                        if (trackId > 0) id = String.valueOf(trackId);
                    }
                    if (!id.isEmpty()) {
                        return "https://discoveryprovider.audius.co/v1/tracks/" + id + "/stream?app_name=AURA";
                    }
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "searchAudiusStream error: " + e.getMessage());
        }
        return null;
    }

    private static String cleanTrackTitle(String title) {
        if (title == null) return "";
        return title.replaceAll("\\(.*?\\)", "")
                    .replaceAll("\\[.*?\\]", "")
                    .replaceAll("(?i)\\b(from|ost|feat\\.|ft\\.|original|motion|picture|soundtrack)\\b.*", "")
                    .replaceAll("[-–—].*", "")
                    .trim();
    }

    private static String extractPrimaryArtist(String artist) {
        if (artist == null) return "";
        String[] parts = artist.split("(?i)[,&/]|\\bfeat\\.?\\b|\\bft\\.?\\b");
        return parts.length > 0 ? parts[0].trim() : artist.trim();
    }

    public static String resolveArtistAlias(String name) {
        if (name == null || name.trim().isEmpty()) return "";
        String norm = name.trim().toLowerCase().replaceAll("[^a-z0-9]", "");
        switch (norm) {
            case "ssthaman":
            case "sthaman":
            case "thaman":
            case "thamans":
                return "Thaman S";
            case "anirudh":
            case "anirudhravichander":
                return "Anirudh Ravichander";
            case "arrahman":
            case "rahman":
                return "A.R. Rahman";
            case "gvprakash":
            case "gvprakashkumar":
                return "G.V. Prakash Kumar";
            case "dsp":
            case "devisriprasad":
                return "Devi Sri Prasad";
            case "yuvan":
            case "yuvanshankar":
            case "yuvanshankarraja":
            case "u1":
                return "Yuvan Shankar Raja";
            case "harris":
            case "harrisjayaraj":
                return "Harris Jayaraj";
            case "saiabhyankar":
            case "saiabhyankkar":
                return "Sai Abhyankkar";
            case "santhoshnarayanan":
            case "sana":
                return "Santhosh Narayanan";
            case "sidsriram":
                return "Sid Sriram";
            case "sushinshyam":
                return "Sushin Shyam";
            case "spb":
            case "spbalasubrahmanyam":
                return "S.P. Balasubrahmanyam";
            case "dimman":
                return "D. Imman";
            case "hiphoptamizha":
                return "Hiphop Tamizha";
            case "ilaiyaraaja":
            case "ilayaraja":
                return "Ilaiyaraaja";
            default:
                return name.trim();
        }
    }

    private static final Set<String> VERIFIED_ARTIST_NAMES = new HashSet<>(Arrays.asList(
        "anirudh ravichander", "anirudh", "sai abhyankar", "sai abhyankkar", "a r rahman", "ar rahman", "a. r. rahman",
        "harris jayaraj", "yuvan shankar raja", "yuvan", "sid sriram", "santhosh narayanan",
        "g v prakash kumar", "gv prakash kumar", "g. v. prakash kumar", "ilaiyaraaja", "ilayaraja",
        "d imman", "d. imman", "hiphop tamizha", "shankar mahadevan", "k s chithra", "ks chithra",
        "s p balasubrahmanyam", "sp balasubrahmanyam", "spb", "shreya ghoshal", "vijay antony",
        "sean roldan", "thaman s", "s thaman", "s. thaman", "ss thaman", "s.s. thaman", "s.s thaman", "thaman", "ssthaman", "devi sri prasad", "dsp",
        "leon james", "vivek mervin", "vivek-mervin", "pradeep kumar", "sushin shyam",
        "deepak blue", "jonita gandhi", "badshah", "arijit singh", "diljit dosanjh",
        "neha kakkar", "armaan malik", "vishal-shekhar", "vishal shekhar", "pritam",
        "sachin-jigar", "sachin jigar", "amit trivedi", "atif aslam", "darshan raval",
        "kk", "sonu nigam", "sunidhi chauhan", "shaan", "udit narayan", "kumar sanu",
        "alka yagnik", "lata mangeshkar", "mohammed rafi", "kishore kumar", "asha bhosle",
        "hariharan", "unni menon", "sujatha", "swarnalatha", "chinmayi", "shweta mohan",
        "andrea jeremiah", "dhanush", "silambarasan tr", "str", "heshem abdul wahab",
        "sam c s", "sam cs", "sam c.s.", "ghibran", "dharan kumar", "the weeknd",
        "taylor swift", "billie eilish", "ed sheeran", "drake", "dua lipa", "bruno mars",
        "coldplay", "imagine dragons", "post malone", "ariana grande", "justin bieber",
        "kendrick lamar", "eminem", "adele"
    ));

    private static boolean isCompoundArtistName(String artistName) {
        if (artistName == null) return true;
        String lower = artistName.trim().toLowerCase();
        return lower.contains(",")
            || lower.contains("&")
            || lower.contains("/")
            || lower.contains("|")
            || lower.matches(".*\\b(feat\\.?|ft\\.?|featuring|with|vs\\.?|and|x)\\b.*");
    }

    public static boolean isVerifiedArtist(String artistName) {
        if (artistName == null || artistName.trim().isEmpty()) return false;
        if (isCompoundArtistName(artistName)) return false;
        String clean = artistName.trim().toLowerCase();
        // Reject imposter patterns and fan clones
        if (clean.matches(".*\\b(fan|fans|status|remix|remixes|club|dj|mashup|edit|slowed|reverb|cover|tribute|parody|lyrics|bgm|loop|leaks|unofficial|mix|beats|whatsapp|shorts|reels)\\b.*")) {
            return false;
        }
        String norm = clean.replaceAll("[^a-z0-9]", "");
        String canonNorm = resolveArtistAlias(artistName).toLowerCase().replaceAll("[^a-z0-9]", "");
        for (String v : VERIFIED_ARTIST_NAMES) {
            String vNorm = v.replaceAll("[^a-z0-9]", "");
            if (norm.equals(vNorm) || canonNorm.equals(vNorm)) {
                return true;
            }
        }
        return false;
    }

    private JSONObject getAlbumDetails(String albumId) {
        if (albumId == null || albumId.isEmpty()) return null;

        if (albumCache.containsKey(albumId)) {
            return albumCache.get(albumId);
        }

        try {
            // Case 1: JioSaavn Album (saavn_album_<id> or pure digits)
            if (albumId.startsWith("saavn_album_") || albumId.matches("^\\d+$")) {
                String saavnId = albumId.replace("saavn_album_", "");
                String url = "https://www.jiosaavn.com/api.php?__call=content.getAlbumDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&albumid=" + saavnId;
                String resp = httpGet(url, 8000);
                if (resp != null && !resp.isEmpty()) {
                    JSONObject json = new JSONObject(resp);
                    String title = unescapeHtml(json.optString("title", json.optString("name", "Untitled Album")));
                    String artist = unescapeHtml(json.optString("primary_artists", json.optString("music", json.optString("subtitle", "Soundtrack"))));
                    String artwork = upgradeArtwork(json.optString("image", ""));
                    int year = 2024;
                    try {
                        year = Integer.parseInt(json.optString("year", "2024"));
                    } catch (Exception ignored) {}
                    String genre = json.optString("language", "Soundtrack");

                    JSONArray rawSongs = json.optJSONArray("list");
                    if (rawSongs == null || rawSongs.length() == 0) {
                        rawSongs = json.optJSONArray("songs");
                    }

                    JSONArray tracks = new JSONArray();
                    if (rawSongs != null) {
                        for (int i = 0; i < rawSongs.length(); i++) {
                            try {
                                JSONObject s = rawSongs.getJSONObject(i);
                                String rawId = s.optString("id", "");
                                if (rawId.isEmpty()) continue;
                                String trackId = "saavn_" + rawId;
                                String songTitle = unescapeHtml(s.optString("song", s.optString("title", "Track " + (i + 1))));

                                JSONObject moreInfo = s.optJSONObject("more_info");
                                String candidateArtist = s.optString("primary_artists", "");
                                if (candidateArtist.isEmpty()) candidateArtist = s.optString("singers", "");
                                if (candidateArtist.isEmpty() && moreInfo != null) candidateArtist = moreInfo.optString("music", "");
                                if (candidateArtist.isEmpty()) candidateArtist = artist;
                                String songArtist = unescapeHtml(candidateArtist);

                                String songArtwork = upgradeArtwork(s.optString("image", artwork));
                                int duration = 210;
                                if (moreInfo != null && moreInfo.has("duration")) {
                                    try {
                                        duration = Integer.parseInt(moreInfo.optString("duration", "210"));
                                    } catch (Exception ignored) {}
                                } else {
                                    try {
                                        duration = Integer.parseInt(s.optString("duration", "210"));
                                    } catch (Exception ignored) {}
                                }

                                String encUrl = s.optString("encrypted_media_url", "");
                                if (encUrl.isEmpty() && moreInfo != null) {
                                    encUrl = moreInfo.optString("encrypted_media_url", "");
                                }

                                String directAudioUrl = null;
                                if (!encUrl.isEmpty()) {
                                    directAudioUrl = decryptSaavnMediaUrl(encUrl, "HIGH");
                                    if (directAudioUrl != null && !directAudioUrl.isEmpty()) {
                                        streamUrlCache.put(trackId, directAudioUrl);
                                        streamUrlCache.put(trackId + "_HIGH", directAudioUrl);
                                        streamUrlCache.put(trackId + "_STANDARD", directAudioUrl.replace("_320.mp4", "_160.mp4"));
                                    }
                                }

                                String audioUrl = (directAudioUrl != null && !directAudioUrl.isEmpty())
                                        ? directAudioUrl
                                        : "/api/v1/tracks/online/" + trackId + "/stream";

                                String pArtist = extractPrimaryArtist(songArtist);
                                JSONObject tObj = new JSONObject();
                                tObj.put("id", trackId);
                                tObj.put("title", songTitle);
                                tObj.put("artist", songArtist);
                                tObj.put("artistId", "artist_" + URLEncoder.encode(pArtist, "UTF-8") + "__" + URLEncoder.encode(pArtist, "UTF-8"));
                                tObj.put("album", title);
                                tObj.put("albumId", albumId);
                                tObj.put("duration", duration);
                                tObj.put("genre", genre);
                                tObj.put("artwork", songArtwork);
                                tObj.put("audioUrl", audioUrl);
                                tObj.put("playCount", s.optInt("play_count", 300000));
                                tObj.put("isOnline", true);
                                tObj.put("codec", "AAC");
                                tObj.put("bitrate", 320);
                                tObj.put("qualityTier", "HIGH");
                                tObj.put("year", year);

                                tracks.put(tObj);
                            } catch (Exception itemEx) {
                                Log.w(TAG, "Error parsing track " + i + " in album " + albumId + ": " + itemEx.getMessage());
                            }
                        }
                    }

                    if (tracks.length() > 0) {
                        String pAlbArtist = extractPrimaryArtist(artist);
                        JSONObject alb = new JSONObject();
                        alb.put("id", albumId);
                        alb.put("title", title);
                        alb.put("artist", artist);
                        alb.put("artistId", "artist_" + URLEncoder.encode(pAlbArtist, "UTF-8") + "__" + URLEncoder.encode(pAlbArtist, "UTF-8"));
                        alb.put("artwork", artwork);
                        alb.put("year", year);
                        alb.put("genre", genre);
                        alb.put("trackCount", tracks.length());
                        alb.put("tracks", tracks);
                        albumCache.put(albumId, alb);
                        return alb;
                    }
                }
            }

            // Case 2: iTunes Album (e.g. itunes_album_1705952061)
            if (albumId.startsWith("itunes_album_")) {
                String cleanId = albumId.replace("itunes_album_", "");
                String url = "https://itunes.apple.com/lookup?id=" + cleanId + "&entity=song&limit=60";
                String resp = httpGet(url, 6000);
                if (resp != null && !resp.isEmpty()) {
                    JSONObject json = new JSONObject(resp);
                    JSONArray results = json.optJSONArray("results");
                    if (results != null && results.length() > 0) {
                        JSONObject col = results.getJSONObject(0);
                        String title = col.optString("collectionName", "Untitled Album");
                        String artist = col.optString("artistName", "Various Artists");
                        String artwork = upgradeArtwork(col.optString("artworkUrl100", ""));
                        String genre = col.optString("primaryGenreName", "Soundtrack");
                        int year = 2024;
                        String relDate = col.optString("releaseDate", "");
                        if (relDate.length() >= 4) {
                            try { year = Integer.parseInt(relDate.substring(0, 4)); } catch (Exception ignored) {}
                        }

                        JSONArray tracks = new JSONArray();
                        for (int i = 1; i < results.length(); i++) {
                            JSONObject item = results.getJSONObject(i);
                            long trackIdNum = item.optLong("trackId", 0);
                            if (trackIdNum == 0) continue;
                            String trackId = "itunes_" + trackIdNum;
                            String songTitle = item.optString("trackName", "Track " + i);
                            String songArtist = item.optString("artistName", artist);
                            String songArtwork = upgradeArtwork(item.optString("artworkUrl100", artwork));
                            int duration = (int) (item.optLong("trackTimeMillis", 180000) / 1000);
                            String previewUrl = item.optString("previewUrl", "");

                            String audioUrl = "/api/v1/tracks/online/" + trackId + "/stream";

                            String pArtist = extractPrimaryArtist(songArtist);
                            JSONObject tObj = new JSONObject();
                            tObj.put("id", trackId);
                            tObj.put("title", songTitle);
                            tObj.put("artist", songArtist);
                            tObj.put("artistId", "artist_" + URLEncoder.encode(pArtist, "UTF-8") + "__" + URLEncoder.encode(pArtist, "UTF-8"));
                            tObj.put("album", title);
                            tObj.put("albumId", albumId);
                            tObj.put("duration", duration);
                            tObj.put("genre", genre);
                            tObj.put("artwork", songArtwork);
                            tObj.put("audioUrl", audioUrl);
                            tObj.put("playCount", 200000);
                            tObj.put("isOnline", true);
                            tObj.put("codec", "AAC");
                            tObj.put("bitrate", 256);
                            tObj.put("qualityTier", "STANDARD");
                            tObj.put("year", year);

                            tracks.put(tObj);
                        }

                        if (tracks.length() > 0) {
                            String pAlbArtist = extractPrimaryArtist(artist);
                            JSONObject alb = new JSONObject();
                            alb.put("id", albumId);
                            alb.put("title", title);
                            alb.put("artist", artist);
                            alb.put("artistId", "artist_" + URLEncoder.encode(pAlbArtist, "UTF-8") + "__" + URLEncoder.encode(pAlbArtist, "UTF-8"));
                            alb.put("artwork", artwork);
                            alb.put("year", year);
                            alb.put("genre", genre);
                            alb.put("trackCount", tracks.length());
                            alb.put("tracks", tracks);
                            return alb;
                        }
                    }
                }
            }

            // Case 3: Title / Keyword query fallback
            String cleanQuery = albumId.replace("saavn_album_", "").replace("itunes_album_", "").replace("album_", "");
            String decoded = URLDecoder.decode(cleanQuery, "UTF-8").replace('_', ' ').trim();

            // 1. Try JioSaavn album search to locate official album ID using core title + candidate matching
            try {
                String coreTitle = decoded
                        .replaceAll("(?i)\\s*\\([^)]*(?:score|soundtrack|ost|bgm|motion\\s*picture|original)[^)]*\\)", "")
                        .replaceAll("(?i)\\b(original\\s+background\\s+score|background\\s+score|original\\s+score|soundtrack|ost|bgm|original\\s+motion\\s+picture\\s+soundtrack)\\b", "")
                        .trim();
                String searchQuery = coreTitle.isEmpty() ? decoded : coreTitle;

                String saavnSearchAlbUrl = "https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=" + URLEncoder.encode(searchQuery, "UTF-8") + "&n=15&p=1";
                String saavnAlbResp = httpGet(saavnSearchAlbUrl, 5000);
                if (saavnAlbResp != null && !saavnAlbResp.isEmpty()) {
                    JSONObject saavnAlbJson = new JSONObject(saavnAlbResp);
                    JSONArray albRes = saavnAlbJson.optJSONArray("results");
                    if (albRes != null && albRes.length() > 0) {
                        JSONObject bestAlb = null;
                        String normDecoded = decoded.toLowerCase().replaceAll("[^a-z0-9]", "");
                        String normCore = coreTitle.toLowerCase().replaceAll("[^a-z0-9]", "");
                        boolean wantsScore = decoded.toLowerCase().matches(".*(score|soundtrack|ost|bgm).*");

                        // Pass 1: Exact normalized match
                        for (int i = 0; i < albRes.length(); i++) {
                            JSONObject cand = albRes.getJSONObject(i);
                            String cTitle = unescapeHtml(cand.optString("title", cand.optString("name", ""))).toLowerCase().replaceAll("[^a-z0-9]", "");
                            if (cTitle.equals(normDecoded)) {
                                bestAlb = cand;
                                break;
                            }
                        }

                        // Pass 2: Score match if requested - candidate MUST contain core title
                        if (bestAlb == null && wantsScore) {
                            for (int i = 0; i < albRes.length(); i++) {
                                JSONObject cand = albRes.getJSONObject(i);
                                String cTitle = unescapeHtml(cand.optString("title", cand.optString("name", ""))).toLowerCase();
                                String cNorm = cTitle.replaceAll("[^a-z0-9]", "");
                                if (cTitle.matches(".*(score|soundtrack|ost|bgm).*") && (normCore.isEmpty() || cNorm.contains(normCore) || normCore.contains(cNorm))) {
                                    bestAlb = cand;
                                    break;
                                }
                            }
                        }

                        // Pass 3: Core title match
                        if (bestAlb == null && !normCore.isEmpty()) {
                            for (int i = 0; i < albRes.length(); i++) {
                                JSONObject cand = albRes.getJSONObject(i);
                                String cTitle = unescapeHtml(cand.optString("title", cand.optString("name", ""))).toLowerCase().replaceAll("[^a-z0-9]", "");
                                if (cTitle.contains(normCore) || normCore.contains(cTitle)) {
                                    bestAlb = cand;
                                    break;
                                }
                            }
                        }

                        if (bestAlb == null) {
                            bestAlb = albRes.getJSONObject(0);
                        }

                        String foundId = bestAlb.optString("id", "");
                        if (!foundId.isEmpty()) {
                            JSONObject foundAlb = getAlbumDetails("saavn_album_" + foundId);
                            if (foundAlb != null && foundAlb.optJSONArray("tracks") != null && foundAlb.optJSONArray("tracks").length() > 0) {
                                foundAlb.put("id", albumId);
                                albumCache.put(albumId, foundAlb);
                                return foundAlb;
                            }
                        }
                    }
                }
            } catch (Exception ignored) {}

            // 1b. If score was requested and not yet matched, try searching explicitly with "background score" or "ost"
            if (decoded.toLowerCase().matches(".*(score|soundtrack|ost|bgm).*")) {
                try {
                    String coreTitle = decoded
                            .replaceAll("(?i)\\s*\\([^)]*(?:score|soundtrack|ost|bgm|motion\\s*picture|original)[^)]*\\)", "")
                            .replaceAll("(?i)\\b(original\\s+background\\s+score|background\\s+score|original\\s+score|soundtrack|ost|bgm|original\\s+motion\\s+picture\\s+soundtrack)\\b", "")
                            .trim();
                    String scoreQuery = (coreTitle.isEmpty() ? decoded : coreTitle) + " background score";
                    String scoreAlbUrl = "https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=" + URLEncoder.encode(scoreQuery, "UTF-8") + "&n=10&p=1";
                    String scoreResp = httpGet(scoreAlbUrl, 6000);
                    if (scoreResp != null && !scoreResp.isEmpty()) {
                        JSONObject saavnAlbJson = new JSONObject(scoreResp);
                        JSONArray albRes = saavnAlbJson.optJSONArray("results");
                        if (albRes != null && albRes.length() > 0) {
                            String foundId = albRes.getJSONObject(0).optString("id", "");
                            if (!foundId.isEmpty()) {
                                JSONObject foundAlb = getAlbumDetails("saavn_album_" + foundId);
                                if (foundAlb != null && foundAlb.optJSONArray("tracks") != null && foundAlb.optJSONArray("tracks").length() > 0) {
                                    foundAlb.put("id", albumId);
                                    albumCache.put(albumId, foundAlb);
                                    return foundAlb;
                                }
                            }
                        }
                    }
                } catch (Exception ignored) {}
            }

            // 2. Try iTunes album search fallback
            try {
                String itunesSearchAlbUrl = "https://itunes.apple.com/search?term=" + URLEncoder.encode(decoded, "UTF-8") + "&country=IN&entity=album&limit=3";
                String itunesAlbResp = httpGet(itunesSearchAlbUrl, 4500);
                if (itunesAlbResp != null && !itunesAlbResp.isEmpty()) {
                    JSONObject itJson = new JSONObject(itunesAlbResp);
                    JSONArray itRes = itJson.optJSONArray("results");
                    if (itRes != null && itRes.length() > 0) {
                        long itColId = itRes.getJSONObject(0).optLong("collectionId", 0);
                        if (itColId > 0) {
                            JSONObject foundItAlb = getAlbumDetails("itunes_album_" + itColId);
                            if (foundItAlb != null) {
                                foundItAlb.put("id", albumId);
                                albumCache.put(albumId, foundItAlb);
                                return foundItAlb;
                            }
                        }
                    }
                }
            } catch (Exception ignored) {}

            // 3. Song search fallback (querying core clean title to avoid score keyword dropouts)
            String cleanQueryCore = decoded
                    .replaceAll("(?i)\\s*\\([^)]*(?:score|soundtrack|ost|bgm|motion\\s*picture|original)[^)]*\\)", "")
                    .replaceAll("(?i)\\b(original\\s+background\\s+score|background\\s+score|original\\s+score|soundtrack|ost|bgm|original\\s+motion\\s+picture\\s+soundtrack)\\b", "")
                    .trim();
            JSONObject bundle = searchOnlineCatalog(!cleanQueryCore.isEmpty() ? cleanQueryCore : decoded, null, 50);
            JSONArray tracks = bundle.optJSONArray("tracks");
            if (tracks != null && tracks.length() > 0) {
                JSONObject first = tracks.getJSONObject(0);
                JSONObject alb = new JSONObject();
                alb.put("id", albumId);
                alb.put("title", first.optString("album", decoded));
                alb.put("artist", first.optString("artist", "Soundtrack"));
                alb.put("artistId", first.optString("artistId", ""));
                alb.put("artwork", first.optString("artwork", ""));
                alb.put("year", first.optInt("year", 2024));
                alb.put("genre", first.optString("genre", "Soundtrack"));
                alb.put("trackCount", tracks.length());
                alb.put("tracks", tracks);
                albumCache.put(albumId, alb);
                return alb;
            }
        } catch (Exception e) {
            Log.e(TAG, "getAlbumDetails error for " + albumId + ": " + e.getMessage(), e);
        }

        return null;
    }

    private JSONObject getArtistPageDetails(String rawArtistId) {
        if (rawArtistId == null || rawArtistId.isEmpty()) return null;

        try {
            String decoded = rawArtistId;
            for (int d = 0; d < 2 && decoded.contains("%"); d++) {
                try { decoded = URLDecoder.decode(decoded, "UTF-8"); } catch (Exception ignored) { break; }
            }
            String searchName = decoded;
            String potentialNumericId = null;

            if (decoded.contains("__")) {
                String[] parts = decoded.split("__");
                searchName = parts.length > 1 ? parts[1] : parts[0];
                String idPart = parts[0].replace("itunes_artist_", "").replace("artist_", "").replace("saavn_artist_", "");
                if (idPart.matches("^\\d+$")) {
                    potentialNumericId = idPart;
                }
            }

            searchName = searchName.replace("itunes_artist_", "").replace("artist_", "").replace("saavn_artist_", "").trim();
            if (searchName.matches("^\\d+$")) {
                potentialNumericId = searchName;
            }

            String saavnId = potentialNumericId;

            // If we don't have numeric id, resolve through search.getArtistResults verifying name similarity
            if (saavnId == null || saavnId.isEmpty()) {
                String cleanQueryName = resolveArtistAlias(extractPrimaryArtist(searchName));
                String normQueryName = cleanQueryName.toLowerCase().replaceAll("[^a-z0-9]", "");
                String searchUrl = "https://www.jiosaavn.com/api.php?__call=search.getArtistResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=" + URLEncoder.encode(cleanQueryName, "UTF-8") + "&n=6&p=1";
                String searchResp = httpGet(searchUrl, 5000);
                if (searchResp != null && !searchResp.isEmpty()) {
                    JSONObject sJson = new JSONObject(searchResp);
                    JSONArray sResults = sJson.optJSONArray("results");
                    if (sResults != null && sResults.length() > 0) {
                        JSONObject chosen = null;
                        for (int i = 0; i < sResults.length(); i++) {
                            JSONObject cand = sResults.getJSONObject(i);
                            String candName = unescapeHtml(cand.optString("name", ""));
                            String candNorm = candName.toLowerCase().replaceAll("[^a-z0-9]", "");
                            boolean nameMatch = !normQueryName.isEmpty() && (candNorm.equals(normQueryName)
                                || candNorm.startsWith(normQueryName) || normQueryName.startsWith(candNorm)
                                || candNorm.contains(normQueryName));
                            if (!nameMatch) continue;
                            String candImg = cand.optString("image", "");
                            if (candImg.contains("artist-default-")) continue; // skip dummy placeholder
                            if (chosen == null) {
                                chosen = cand;
                            } else if (cand.optInt("entity", 0) == 1 && chosen.optInt("entity", 0) == 0) {
                                chosen = cand;
                            } else if (cand.optInt("ctr", 0) > chosen.optInt("ctr", 0)) {
                                chosen = cand;
                            }
                        }
                        if (chosen != null) {
                            saavnId = chosen.optString("id", "");
                        }
                    }
                }
            }

            // If we have saavnId, query full rich artist.getArtistPageDetails
            if (saavnId != null && !saavnId.isEmpty()) {
                String pageUrl = "https://www.jiosaavn.com/api.php?__call=artist.getArtistPageDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&artistId=" + saavnId;
                String pageResp = httpGet(pageUrl, 6000);
                if (pageResp != null && !pageResp.isEmpty()) {
                    JSONObject pageJson = new JSONObject(pageResp);
                    String officialName = unescapeHtml(pageJson.optString("name", searchName));
                    String avatar = upgradeArtwork(pageJson.optString("image", ""));
                    boolean isVerified = pageJson.optBoolean("isVerified", false) || isVerifiedArtist(officialName);

                    int fanCount = 0;
                    try {
                        fanCount = Integer.parseInt(pageJson.optString("fan_count", "0"));
                    } catch (Exception ignored) {}

                    String dominantLang = pageJson.optString("dominantLanguage", "");
                    String dominantType = pageJson.optString("dominantType", "");
                    String genre = (dominantLang.isEmpty() ? "Soundtrack" : dominantLang) +
                            (dominantType.isEmpty() ? "" : " • " + dominantType);

                    // Parse Top Songs
                    JSONArray rawTopSongs = pageJson.optJSONArray("topSongs");
                    JSONArray topTracks = new JSONArray();
                    if (rawTopSongs != null) {
                        for (int i = 0; i < rawTopSongs.length(); i++) {
                            JSONObject s = rawTopSongs.getJSONObject(i);
                            String rawId = s.optString("id", "");
                            if (rawId.isEmpty()) continue;
                            String trackId = "saavn_" + rawId;
                            String songTitle = unescapeHtml(s.optString("title", s.optString("song", "Track " + (i + 1))));
                            String songArtist = unescapeHtml(s.optString("subtitle", s.optString("primary_artists", officialName)));
                            String songArtwork = upgradeArtwork(s.optString("image", avatar));

                            JSONObject moreInfo = s.optJSONObject("more_info");
                            String album = "Soundtrack";
                            String albId = "";
                            int duration = 210;
                            String directAudioUrl = null;

                            if (moreInfo != null) {
                                album = unescapeHtml(moreInfo.optString("album", "Soundtrack"));
                                albId = moreInfo.optString("album_id", "");
                                try {
                                    duration = Integer.parseInt(moreInfo.optString("duration", "210"));
                                } catch (Exception ignored) {}

                                String encUrl = moreInfo.optString("encrypted_media_url", "");
                                if (!encUrl.isEmpty()) {
                                    directAudioUrl = decryptSaavnMediaUrl(encUrl, "HIGH");
                                    if (directAudioUrl != null && !directAudioUrl.isEmpty()) {
                                        streamUrlCache.put(trackId, directAudioUrl);
                                        streamUrlCache.put(trackId + "_HIGH", directAudioUrl);
                                        streamUrlCache.put(trackId + "_STANDARD", directAudioUrl.replace("_320.mp4", "_160.mp4"));
                                    }
                                }
                            }

                            String audioUrl = (directAudioUrl != null && !directAudioUrl.isEmpty())
                                    ? directAudioUrl
                                    : "/api/v1/tracks/online/" + trackId + "/stream";

                            JSONObject tObj = new JSONObject();
                            tObj.put("id", trackId);
                            tObj.put("title", songTitle);
                            tObj.put("artist", songArtist);
                            tObj.put("artistId", "artist_" + saavnId + "__" + URLEncoder.encode(officialName, "UTF-8"));
                            tObj.put("album", album);
                            tObj.put("albumId", albId.isEmpty() ? "" : "saavn_album_" + albId);
                            tObj.put("duration", duration);
                            tObj.put("genre", genre);
                            tObj.put("artwork", songArtwork);
                            tObj.put("audioUrl", audioUrl);
                            tObj.put("isOnline", true);
                            tObj.put("codec", "AAC");
                            tObj.put("bitrate", 320);
                            tObj.put("qualityTier", "HIGH");
                            tObj.put("year", s.optInt("year", 2024));

                            JSONArray trackVariants = new JSONArray();
                            JSONObject v320 = new JSONObject();
                            v320.put("id", trackId + "_high");
                            v320.put("trackId", trackId);
                            v320.put("qualityTier", "HIGH");
                            v320.put("codec", "AAC");
                            v320.put("bitrate", 320);
                            v320.put("sampleRate", 44100);
                            v320.put("mimeType", "audio/mp4");
                            v320.put("streamUrl", audioUrl.replace("_160.mp4", "_320.mp4").replace("_96.mp4", "_320.mp4"));
                            trackVariants.put(v320);
                            tObj.put("variants", trackVariants);

                            topTracks.put(tObj);
                        }
                    }

                    // Parse Top Albums
                    JSONArray rawTopAlbums = pageJson.optJSONArray("topAlbums");
                    JSONArray albums = new JSONArray();
                    if (rawTopAlbums != null) {
                        for (int i = 0; i < rawTopAlbums.length(); i++) {
                            JSONObject a = rawTopAlbums.getJSONObject(i);
                            String aId = a.optString("id", "");
                            if (aId.isEmpty()) continue;
                            String albTitle = unescapeHtml(a.optString("title", a.optString("name", "Album " + (i + 1))));
                            String albArtist = unescapeHtml(a.optString("subtitle", officialName));
                            String albArtwork = upgradeArtwork(a.optString("image", avatar));
                            int year = 2024;
                            try {
                                year = Integer.parseInt(a.optString("year", "2024"));
                            } catch (Exception ignored) {}

                            int trackCount = 6;
                            JSONObject mInfo = a.optJSONObject("more_info");
                            if (mInfo != null) {
                                try {
                                    trackCount = Integer.parseInt(mInfo.optString("song_count", "6"));
                                } catch (Exception ignored) {}
                            }

                            JSONObject albObj = new JSONObject();
                            albObj.put("id", "saavn_album_" + aId);
                            albObj.put("title", albTitle);
                            albObj.put("artist", albArtist);
                            albObj.put("artistId", "artist_" + saavnId + "__" + URLEncoder.encode(officialName, "UTF-8"));
                            albObj.put("artwork", albArtwork);
                            albObj.put("year", year);
                            albObj.put("genre", a.optString("language", dominantLang.isEmpty() ? "Soundtrack" : dominantLang));
                            albObj.put("trackCount", trackCount);
                            albObj.put("releaseType", "album");

                            albums.put(albObj);
                        }
                    }

                    // Parse Singles if present
                    JSONArray rawSingles = pageJson.optJSONArray("singles");
                    JSONArray singles = new JSONArray();
                    if (rawSingles != null) {
                        for (int i = 0; i < rawSingles.length(); i++) {
                            JSONObject s = rawSingles.getJSONObject(i);
                            String sId = s.optString("id", "");
                            if (sId.isEmpty()) continue;
                            String sTitle = unescapeHtml(s.optString("title", s.optString("name", "Single")));
                            String sArtwork = upgradeArtwork(s.optString("image", avatar));
                            int year = 2024;
                            try { year = Integer.parseInt(s.optString("year", "2024")); } catch (Exception ignored) {}

                            JSONObject sObj = new JSONObject();
                            sObj.put("id", "saavn_album_" + sId);
                            sObj.put("title", sTitle);
                            sObj.put("artist", officialName);
                            sObj.put("artistId", "artist_" + saavnId + "__" + URLEncoder.encode(officialName, "UTF-8"));
                            sObj.put("artwork", sArtwork);
                            sObj.put("year", year);
                            sObj.put("genre", s.optString("language", dominantLang.isEmpty() ? "Soundtrack" : dominantLang));
                            sObj.put("trackCount", 1);
                            sObj.put("releaseType", "single");

                            singles.put(sObj);
                        }
                    }

                    JSONObject artResult = new JSONObject();
                    artResult.put("id", "artist_" + saavnId + "__" + URLEncoder.encode(officialName, "UTF-8"));
                    artResult.put("name", officialName);
                    artResult.put("avatar", avatar);
                    artResult.put("genre", genre);
                    artResult.put("verified", isVerified);
                    artResult.put("fanCount", fanCount);
                    artResult.put("monthlyListeners", fanCount);
                    artResult.put("topTracks", topTracks);
                    artResult.put("albums", albums);
                    artResult.put("singles", singles);
                    return artResult;
                }
            }

            // Fallback: searchOnlineCatalog
            String cleanName = extractPrimaryArtist(searchName);
            JSONObject bundle = searchOnlineCatalog(cleanName, null, 25);
            JSONArray artTracks = bundle.optJSONArray("tracks");
            String artAvatar = "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500";
            if (artTracks != null && artTracks.length() > 0) {
                artAvatar = artTracks.getJSONObject(0).optString("artwork", artAvatar);
            }
            JSONObject artObj = new JSONObject();
            artObj.put("id", rawArtistId);
            artObj.put("name", cleanName);
            artObj.put("avatar", artAvatar);
            artObj.put("genre", "Soundtrack / Pop");
            artObj.put("verified", isVerifiedArtist(cleanName));
            artObj.put("fanCount", 0);
            artObj.put("monthlyListeners", 0);
            artObj.put("topTracks", artTracks != null ? artTracks : new JSONArray());
            artObj.put("albums", bundle.optJSONArray("albums") != null ? bundle.optJSONArray("albums") : new JSONArray());
            artObj.put("singles", new JSONArray());
            return artObj;

        } catch (Exception e) {
            Log.e(TAG, "getArtistPageDetails error: " + e.getMessage(), e);
        }
        return null;
    }
}
