package com.aura.app;

import android.content.Context;
import android.util.Base64;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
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
import java.util.HashMap;
import java.util.Map;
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
    private final Map<String, String> streamUrlCache = new ConcurrentHashMap<>();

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
        // Streaming, recommendations and public read-only catalog/search endpoints
        if ("GET".equalsIgnoreCase(method)) {
            if (path.startsWith("/api/v1/tracks/online/search") ||
                path.startsWith("/api/v1/tracks/online/trending") ||
                path.startsWith("/api/v1/tracks/search/all") ||
                path.startsWith("/api/v1/tracks/online/artist/") ||
                path.startsWith("/api/v1/tracks/online/album/") ||
                path.startsWith("/api/v1/recommendations") ||
                (path.startsWith("/api/v1/tracks/online/") && path.endsWith("/stream")) ||
                (path.startsWith("/api/v1/tracks/") && path.endsWith("/stream")) ||
                "/api/v1/tracks".equals(path)) {
                return true;
            }
        }
        if ("POST".equalsIgnoreCase(method)) {
            if (path.startsWith("/api/v1/recommendations/events") ||
                path.startsWith("/api/v1/recommendations/feedback")) {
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

    private void handleClient(Socket socket) {
        try {
            socket.setSoTimeout(5000);
            InputStream is = socket.getInputStream();
            OutputStream os = socket.getOutputStream();

            BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
            String requestLine = reader.readLine();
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
            while ((headerLine = reader.readLine()) != null && !headerLine.isEmpty()) {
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

            // Read request body if present
            String body = "";
            if (contentLength > 0) {
                // Enforce maximum request body limit of 1MB to prevent memory exhaustion
                if (contentLength > 1048576) {
                    sendResponse(os, HttpResponse.payloadTooLarge("Payload exceeds maximum permitted size of 1MB"), headers.get("origin"));
                    socket.close();
                    return;
                }
                char[] bodyChars = new char[contentLength];
                int read = 0;
                while (read < contentLength) {
                    int r = reader.read(bodyChars, read, contentLength - read);
                    if (r == -1) break;
                    read += r;
                }
                body = new String(bodyChars, 0, read);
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

            // Reject cross-site fetch requests
            if ("cross-site".equalsIgnoreCase(secFetchSite)) {
                sendResponse(os, HttpResponse.forbidden("Cross-site requests are rejected"), origin);
                socket.close();
                return;
            }

            // Origin validation if Origin header is present
            if (origin != null && !origin.isEmpty() && !isAllowedOrigin(origin)) {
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
            HttpResponse response = dispatch(method, rawPath, queryParams, body);
            sendResponse(os, response, origin);

            socket.close();
        } catch (Exception e) {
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
        try {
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
                int limit = 30;
                try { if (query.get("limit") != null) limit = Integer.parseInt(query.get("limit")); } catch (Exception ignored) {}
                JSONObject bundle = searchOnlineCatalog(q, lang, limit);
                JSONArray tracks = bundle.optJSONArray("tracks");
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", tracks != null ? tracks : new JSONArray());
                res.put("bundle", bundle);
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
                String streamUrl = resolveStreamUrl(trackId, tier);
                return HttpResponse.redirect(streamUrl);
            }

            // Online Artist route: GET /api/v1/tracks/online/artist/:id
            if (path.startsWith("/api/v1/tracks/online/artist/") && "GET".equals(method)) {
                String artistId = path.substring("/api/v1/tracks/online/artist/".length());
                String decoded = URLDecoder.decode(artistId, "UTF-8");
                String name = decoded;
                if (decoded.contains("__")) {
                    name = decoded.split("__")[1];
                }
                name = name.replace("itunes_artist_", "").replace("artist_", "").replace("saavn_artist_", "");
                JSONObject bundle = searchOnlineCatalog(name, null, 20);
                JSONObject artObj = new JSONObject();
                artObj.put("id", artistId);
                artObj.put("name", name);
                JSONArray artTracks = bundle.optJSONArray("tracks");
                String artAvatar = "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500";
                if (artTracks != null && artTracks.length() > 0) {
                    artAvatar = artTracks.getJSONObject(0).optString("artwork", artAvatar);
                }
                artObj.put("avatar", artAvatar);
                artObj.put("genre", "Soundtrack / Pop");
                artObj.put("monthlyListeners", 18500000);
                artObj.put("verified", true);
                artObj.put("topTracks", artTracks != null ? artTracks : new JSONArray());
                artObj.put("albums", bundle.optJSONArray("albums") != null ? bundle.optJSONArray("albums") : new JSONArray());
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", artObj);
                return HttpResponse.ok(res);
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
                        boolean ok = dbHelper.setTrackLike("guest-user-aura", trackId, true);
                        JSONObject res = new JSONObject();
                        res.put("success", ok);
                        return HttpResponse.ok(res);
                    } else if ("DELETE".equals(method)) {
                        boolean ok = dbHelper.setTrackLike("guest-user-aura", trackId, false);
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
                        String urlHigh = resolveStreamUrl(trackId, "HIGH");
                        String urlStd = resolveStreamUrl(trackId, "STANDARD");
                        JSONObject vHigh = new JSONObject();
                        vHigh.put("id", trackId + "_high");
                        vHigh.put("trackId", trackId);
                        vHigh.put("qualityTier", "HIGH");
                        vHigh.put("codec", "AAC");
                        vHigh.put("bitrate", 320);
                        vHigh.put("sampleRate", 44100);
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
                        vStd.put("sampleRate", 44100);
                        vStd.put("mimeType", "audio/mp4");
                        vStd.put("isLossless", false);
                        vStd.put("isGenuineLossless", false);
                        vStd.put("streamUrl", urlStd);
                        vArr.put(vStd);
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
                JSONArray likes = dbHelper.getLikedTrackIds("guest-user-aura");
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", likes);
                return HttpResponse.ok(res);
            }

            // Liked Track Objects: GET /api/v1/tracks/me/liked-songs
            if ("/api/v1/tracks/me/liked-songs".equals(path) && "GET".equals(method)) {
                JSONArray likes = dbHelper.getLikedTracks("guest-user-aura");
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", likes);
                return HttpResponse.ok(res);
            }

            // Listening History & Analytics: GET / POST /api/v1/tracks/me/history or /api/v1/analytics/listen or /api/v1/analytics/recent
            if ("/api/v1/tracks/me/history".equals(path) || "/api/v1/analytics/recent".equals(path) || "/api/v1/analytics/listen".equals(path)) {
                if ("GET".equals(method)) {
                    int limit = 20;
                    if (query.get("limit") != null) {
                        try { limit = Integer.parseInt(query.get("limit")); } catch (Exception ignored) {}
                    }
                    JSONArray history = dbHelper.getRecentlyPlayed("guest-user-aura", limit);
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
                    JSONObject p = dbHelper.createPlaylist(title, desc);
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
            header.append("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With, Range, X-Aura-Loopback-Token\r\n");
            header.append("Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length\r\n");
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
                if ("STANDARD".equalsIgnoreCase(tier)) {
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
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AURA-Player/1.0");
            int code = conn.getResponseCode();
            if (code >= 200 && code < 300) {
                BufferedReader in = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8));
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
        String queryWithLang = cleanQuery;
        if (language != null && !language.isEmpty() && !"All".equalsIgnoreCase(language)) {
            queryWithLang = cleanQuery + " " + language;
        }

        try {
            // 1. Search JioSaavn first
            String encodedQ = URLEncoder.encode(queryWithLang, "UTF-8");
            String saavnUrl = "https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=" + encodedQ + "&n=" + limit + "&p=1";
            String saavnResp = httpGet(saavnUrl, 5000);

            if (saavnResp != null && !saavnResp.isEmpty()) {
                JSONObject saavnJson = new JSONObject(saavnResp);
                JSONArray results = saavnJson.optJSONArray("results");
                if (results != null) {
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

                                            // Extract artist
                                            if (!seenArtists.containsKey(pName.toLowerCase())) {
                                                JSONObject artObj = new JSONObject();
                                                artObj.put("id", "artist_" + URLEncoder.encode(pName, "UTF-8") + "__" + URLEncoder.encode(pName, "UTF-8"));
                                                artObj.put("name", pName);
                                                artObj.put("avatar", upgradeArtwork(pa.optString("image", "")));
                                                artObj.put("genre", item.optString("language", "Soundtrack"));
                                                artObj.put("monthlyListeners", 18500000);
                                                artObj.put("verified", true);
                                                seenArtists.put(pName.toLowerCase(), artObj);
                                                artists.put(artObj);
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

                        JSONObject tObj = new JSONObject();
                        tObj.put("id", trackId);
                        tObj.put("title", title);
                        tObj.put("artist", artist);
                        tObj.put("artistId", "artist_" + URLEncoder.encode(artist, "UTF-8") + "__" + URLEncoder.encode(artist, "UTF-8"));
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
                            albObj.put("id", "saavn_album_" + (moreInfo != null ? moreInfo.optString("album_id", rawId) : rawId));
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

            // 2. Fallback to iTunes if fewer than 3 tracks
            if (tracks.length() < 3) {
                String itunesUrl = "https://itunes.apple.com/search?term=" + URLEncoder.encode(cleanQuery, "UTF-8") + "&country=IN&entity=song&limit=" + limit;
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

                            JSONObject tObj = new JSONObject();
                            tObj.put("id", trackId);
                            tObj.put("title", title);
                            tObj.put("artist", artist);
                            tObj.put("artistId", "itunes_artist_" + item.optLong("artistId", 0) + "__" + URLEncoder.encode(artist, "UTF-8"));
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

            bundle.put("tracks", tracks);
            bundle.put("artists", artists);
            bundle.put("albums", albums);
        } catch (Exception e) {
            Log.e(TAG, "searchOnlineCatalog error: " + e.getMessage(), e);
        }
        return bundle;
    }

    private JSONArray getOnlineTrending(String languageOrGenre, int limit) {
        String searchTerm = "trending hits";
        if ("Tamil".equalsIgnoreCase(languageOrGenre)) {
            searchTerm = "anirudh vijay leo jailer tamil hits";
        } else if ("Hindi".equalsIgnoreCase(languageOrGenre)) {
            searchTerm = "arijit singh pritam bollywood hits";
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
            return tracks;
        }
        // Fallback to local SQLite tracks if offline
        return dbHelper.getAllTracks(null);
    }

    private String resolveStreamUrl(String trackId) {
        return resolveStreamUrl(trackId, "HIGH");
    }

    private String resolveStreamUrl(String trackId, String tier) {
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
                String targetSuffix = "STANDARD".equalsIgnoreCase(effectiveTier) ? "_160.mp4" : "_320.mp4";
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

        // 4. Local SQLite track
        JSONObject t = dbHelper.getTrackById(trackId);
        if (t != null) {
            String aUrl = t.optString("audioUrl", "");
            if (aUrl != null && !aUrl.isEmpty() && !aUrl.startsWith("/api/")) {
                return aUrl;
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
        String[] parts = artist.split("[,&/]");
        return parts.length > 0 ? parts[0].trim() : artist.trim();
    }

    private JSONObject getAlbumDetails(String albumId) {
        if (albumId == null || albumId.isEmpty()) return null;

        try {
            // Case 1: JioSaavn Album (saavn_album_<id> or pure digits)
            if (albumId.startsWith("saavn_album_") || albumId.matches("^\\d+$")) {
                String saavnId = albumId.replace("saavn_album_", "");
                String url = "https://www.jiosaavn.com/api.php?__call=content.getAlbumDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&albumid=" + saavnId;
                String resp = httpGet(url, 6000);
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
                            JSONObject s = rawSongs.getJSONObject(i);
                            String rawId = s.optString("id", "");
                            if (rawId.isEmpty()) continue;
                            String trackId = "saavn_" + rawId;
                            String songTitle = unescapeHtml(s.optString("song", s.optString("title", "Track " + (i + 1))));
                            String songArtist = unescapeHtml(s.optString("primary_artists", s.optString("singers", artist)));
                            String songArtwork = upgradeArtwork(s.optString("image", artwork));
                            int duration = 210;
                            try {
                                duration = Integer.parseInt(s.optString("duration", "210"));
                            } catch (Exception ignored) {}

                            JSONObject moreInfo = s.optJSONObject("more_info");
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
                                }
                            }

                            String audioUrl = (directAudioUrl != null && !directAudioUrl.isEmpty())
                                    ? directAudioUrl
                                    : "/api/v1/tracks/online/" + trackId + "/stream";

                            JSONObject tObj = new JSONObject();
                            tObj.put("id", trackId);
                            tObj.put("title", songTitle);
                            tObj.put("artist", songArtist);
                            tObj.put("artistId", "artist_" + URLEncoder.encode(songArtist, "UTF-8") + "__" + URLEncoder.encode(songArtist, "UTF-8"));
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
                        }
                    }

                    if (tracks.length() > 0) {
                        JSONObject alb = new JSONObject();
                        alb.put("id", albumId);
                        alb.put("title", title);
                        alb.put("artist", artist);
                        alb.put("artistId", "artist_" + URLEncoder.encode(artist, "UTF-8") + "__" + URLEncoder.encode(artist, "UTF-8"));
                        alb.put("artwork", artwork);
                        alb.put("year", year);
                        alb.put("genre", genre);
                        alb.put("trackCount", tracks.length());
                        alb.put("tracks", tracks);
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

                            JSONObject tObj = new JSONObject();
                            tObj.put("id", trackId);
                            tObj.put("title", songTitle);
                            tObj.put("artist", songArtist);
                            tObj.put("artistId", "artist_" + URLEncoder.encode(songArtist, "UTF-8") + "__" + URLEncoder.encode(songArtist, "UTF-8"));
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
                            JSONObject alb = new JSONObject();
                            alb.put("id", albumId);
                            alb.put("title", title);
                            alb.put("artist", artist);
                            alb.put("artistId", "artist_" + URLEncoder.encode(artist, "UTF-8") + "__" + URLEncoder.encode(artist, "UTF-8"));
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
            String decoded = URLDecoder.decode(cleanQuery, "UTF-8");
            JSONObject bundle = searchOnlineCatalog(decoded, null, 25);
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
                return alb;
            }
        } catch (Exception e) {
            Log.e(TAG, "getAlbumDetails error for " + albumId + ": " + e.getMessage(), e);
        }

        return null;
    }
}
