/**
 * AURA Mobile — Generator for Android Native SQLite Helper & Embedded Server
 */

const fs = require('fs');
const path = require('path');

const MOBILE_DIR = path.resolve(__dirname, '..', '..', 'AURA-Mobile');
const JAVA_DIR = path.join(MOBILE_DIR, 'android', 'app', 'src', 'main', 'java', 'com', 'aura', 'app');

if (!fs.existsSync(JAVA_DIR)) {
  fs.mkdirSync(JAVA_DIR, { recursive: true });
}

// 1. Generate AuraDatabaseHelper.java
const databaseHelperCode = `package com.aura.app;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.UUID;

/**
 * AURA Android Persistent SQLite Database Helper
 *
 * Manages the local SQLite database (\`dev.db\`) located in the application sandbox.
 * Table schemas match the AURA Prisma schema for conceptual and functional parity
 * with the desktop database.
 */
public class AuraDatabaseHelper extends SQLiteOpenHelper {

    private static final String TAG = "AuraDatabaseHelper";
    public static final String DATABASE_NAME = "dev.db";
    private static final int DATABASE_VERSION = 2;

    private static AuraDatabaseHelper instance;

    public static synchronized AuraDatabaseHelper getInstance(Context context) {
        if (instance == null) {
            instance = new AuraDatabaseHelper(context.getApplicationContext());
        }
        return instance;
    }

    public AuraDatabaseHelper(Context context) {
        super(context, DATABASE_NAME, null, DATABASE_VERSION);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        Log.i(TAG, "Creating AURA database tables in " + DATABASE_NAME);

        // User table
        db.execSQL("CREATE TABLE IF NOT EXISTS User (" +
                "id TEXT PRIMARY KEY, " +
                "email TEXT UNIQUE, " +
                "name TEXT, " +
                "avatarUrl TEXT, " +
                "createdAt TEXT, " +
                "updatedAt TEXT" +
                ");");

        // Track table
        db.execSQL("CREATE TABLE IF NOT EXISTS Track (" +
                "id TEXT PRIMARY KEY, " +
                "title TEXT NOT NULL, " +
                "artist TEXT NOT NULL, " +
                "album TEXT NOT NULL, " +
                "duration INTEGER NOT NULL, " +
                "genre TEXT, " +
                "artworkUrl TEXT, " +
                "audioFileUrl TEXT, " +
                "playCount INTEGER DEFAULT 0, " +
                "isLossless INTEGER DEFAULT 0, " +
                "qualityTier TEXT DEFAULT 'STANDARD', " +
                "createdAt TEXT" +
                ");");

        // Playlist table
        db.execSQL("CREATE TABLE IF NOT EXISTS Playlist (" +
                "id TEXT PRIMARY KEY, " +
                "title TEXT NOT NULL, " +
                "description TEXT, " +
                "coverUrl TEXT, " +
                "isPublic INTEGER DEFAULT 0, " +
                "ownerId TEXT, " +
                "createdAt TEXT, " +
                "updatedAt TEXT" +
                ");");

        // PlaylistTrack table
        db.execSQL("CREATE TABLE IF NOT EXISTS PlaylistTrack (" +
                "id TEXT PRIMARY KEY, " +
                "playlistId TEXT NOT NULL, " +
                "trackId TEXT NOT NULL, " +
                "position INTEGER NOT NULL, " +
                "addedAt TEXT, " +
                "UNIQUE(playlistId, trackId)" +
                ");");

        // UserLikedTrack table
        db.execSQL("CREATE TABLE IF NOT EXISTS UserLikedTrack (" +
                "id TEXT PRIMARY KEY, " +
                "userId TEXT NOT NULL, " +
                "trackId TEXT NOT NULL, " +
                "createdAt TEXT, " +
                "UNIQUE(userId, trackId)" +
                ");");

        // ListeningHistory table
        db.execSQL("CREATE TABLE IF NOT EXISTS ListeningHistory (" +
                "id TEXT PRIMARY KEY, " +
                "userId TEXT NOT NULL, " +
                "trackId TEXT NOT NULL, " +
                "listenedAt TEXT NOT NULL" +
                ");");

        // EQPreset table
        db.execSQL("CREATE TABLE IF NOT EXISTS EQPreset (" +
                "id TEXT PRIMARY KEY, " +
                "userId TEXT, " +
                "name TEXT NOT NULL, " +
                "isSystem INTEGER DEFAULT 0, " +
                "bands TEXT NOT NULL, " +
                "bassBoost REAL DEFAULT 0, " +
                "treble REAL DEFAULT 0, " +
                "stereoPan REAL DEFAULT 0, " +
                "reverbLevel REAL DEFAULT 0, " +
                "createdAt TEXT" +
                ");");

        seedInitialData(db);
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        if (oldVersion < 2) {
            db.execSQL("CREATE TABLE IF NOT EXISTS ListeningHistory (" +
                    "id TEXT PRIMARY KEY, " +
                    "userId TEXT NOT NULL, " +
                    "trackId TEXT NOT NULL, " +
                    "listenedAt TEXT NOT NULL" +
                    ");");
        }
    }

    private void seedInitialData(SQLiteDatabase db) {
        String now = String.valueOf(System.currentTimeMillis());

        // Default Guest User
        ContentValues user = new ContentValues();
        user.put("id", "guest-user-aura");
        user.put("email", "guest@aura.local");
        user.put("name", "AURA Android Listener");
        user.put("avatarUrl", "");
        user.put("createdAt", now);
        user.put("updatedAt", now);
        db.insertWithOnConflict("User", null, user, SQLiteDatabase.CONFLICT_IGNORE);

        // System EQ Presets
        seedEQPreset(db, "eq-flat", "Flat Studio", true, "[0,0,0,0,0,0,0,0,0,0]");
        seedEQPreset(db, "eq-bass-boost", "Bass Boost Pro", true, "[6,5,4,2,0,0,0,1,2,3]");
        seedEQPreset(db, "eq-vocal-clarity", "Vocal Clarity", true, "[-2,-1,0,2,4,5,4,3,2,1]");
        seedEQPreset(db, "eq-electronic", "Electronic / EDM", true, "[5,4,2,0,-1,1,3,4,5,5]");
        seedEQPreset(db, "eq-acoustic", "Acoustic Warmth", true, "[3,2,1,1,2,2,3,3,2,1]");

        // Rich Curated Tracks for Android Experience
        seedTrack(db, "track-sample-1", "Starlight Reverie", "AURA Ensemble", "Cosmic Echoes", 215, "Ambient",
                "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&q=80",
                "https://actions.google.com/sounds/v1/ambient/rain_heavy.ogg", 120, 1, "LOSSLESS");

        seedTrack(db, "track-sample-2", "Neon Midnight", "CyberPulse", "Synthetica", 188, "Synthwave",
                "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=500&q=80",
                "https://actions.google.com/sounds/v1/weather/thunderstorm.ogg", 85, 0, "STANDARD");

        seedTrack(db, "track-sample-3", "Acoustic Sunrise", "Elena Rostova", "Daybreak", 240, "Acoustic",
                "https://images.unsplash.com/photo-1445985543469-72338c05e8e8?w=500&q=80",
                "https://actions.google.com/sounds/v1/water/stream_water.ogg", 64, 1, "HI_RES_LOSSLESS");

        seedTrack(db, "track-sample-4", "Solar Flare", "AURA Ensemble", "Cosmic Echoes", 202, "Electronic",
                "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&q=80",
                "https://actions.google.com/sounds/v1/weather/rain_heavy_wind.ogg", 42, 1, "LOSSLESS");

        seedTrack(db, "track-sample-5", "Velvet Horizons", "CyberPulse", "Synthetica", 230, "Synthwave",
                "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=500&q=80",
                "https://actions.google.com/sounds/v1/water/waves_crashing.ogg", 98, 1, "LOSSLESS");
    }

    private void seedEQPreset(SQLiteDatabase db, String id, String name, boolean isSystem, String bands) {
        ContentValues eq = new ContentValues();
        eq.put("id", id);
        eq.put("name", name);
        eq.put("isSystem", isSystem ? 1 : 0);
        eq.put("bands", bands);
        eq.put("bassBoost", 0.0);
        eq.put("treble", 0.0);
        eq.put("stereoPan", 0.0);
        eq.put("reverbLevel", 0.0);
        eq.put("createdAt", String.valueOf(System.currentTimeMillis()));
        db.insertWithOnConflict("EQPreset", null, eq, SQLiteDatabase.CONFLICT_IGNORE);
    }

    private void seedTrack(SQLiteDatabase db, String id, String title, String artist, String album, int duration, String genre, String artwork, String audioUrl, int plays, int isLossless, String tier) {
        ContentValues t = new ContentValues();
        t.put("id", id);
        t.put("title", title);
        t.put("artist", artist);
        t.put("album", album);
        t.put("duration", duration);
        t.put("genre", genre);
        t.put("artworkUrl", artwork);
        t.put("audioFileUrl", audioUrl);
        t.put("playCount", plays);
        t.put("isLossless", isLossless);
        t.put("qualityTier", tier);
        t.put("createdAt", String.valueOf(System.currentTimeMillis()));
        db.insertWithOnConflict("Track", null, t, SQLiteDatabase.CONFLICT_IGNORE);
    }

    // --- Data Access Methods for Embedded HTTP API ---

    private JSONObject cursorToTrack(Cursor cursor) throws Exception {
        JSONObject obj = new JSONObject();
        obj.put("id", cursor.getString(cursor.getColumnIndexOrThrow("id")));
        obj.put("title", cursor.getString(cursor.getColumnIndexOrThrow("title")));
        obj.put("artist", cursor.getString(cursor.getColumnIndexOrThrow("artist")));
        obj.put("album", cursor.getString(cursor.getColumnIndexOrThrow("album")));
        obj.put("duration", cursor.getInt(cursor.getColumnIndexOrThrow("duration")));
        obj.put("genre", cursor.getString(cursor.getColumnIndexOrThrow("genre")));
        obj.put("artworkUrl", cursor.getString(cursor.getColumnIndexOrThrow("artworkUrl")));
        obj.put("audioUrl", cursor.getString(cursor.getColumnIndexOrThrow("audioFileUrl")));
        obj.put("playCount", cursor.getInt(cursor.getColumnIndexOrThrow("playCount")));
        obj.put("isLossless", cursor.getInt(cursor.getColumnIndexOrThrow("isLossless")) == 1);
        obj.put("qualityTier", cursor.getString(cursor.getColumnIndexOrThrow("qualityTier")));
        return obj;
    }

    public JSONArray getAllTracks(String search) {
        JSONArray arr = new JSONArray();
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            if (search != null && !search.trim().isEmpty()) {
                String term = "%" + search.trim() + "%";
                cursor = db.rawQuery("SELECT * FROM Track WHERE title LIKE ? OR artist LIKE ? OR album LIKE ? ORDER BY createdAt DESC", new String[]{term, term, term});
            } else {
                cursor = db.rawQuery("SELECT * FROM Track ORDER BY createdAt DESC", null);
            }
            if (cursor.moveToFirst()) {
                do {
                    arr.put(cursorToTrack(cursor));
                } while (cursor.moveToNext());
            }
        } catch (Exception e) {
            Log.e(TAG, "Error fetching tracks: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return arr;
    }

    public JSONObject getTrackById(String id) {
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            cursor = db.rawQuery("SELECT * FROM Track WHERE id = ?", new String[]{id});
            if (cursor.moveToFirst()) {
                return cursorToTrack(cursor);
            }
        } catch (Exception e) {
            Log.e(TAG, "Error fetching track by id: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return null;
    }

    public JSONArray getLikedTrackIds(String userId) {
        JSONArray arr = new JSONArray();
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            cursor = db.rawQuery("SELECT trackId FROM UserLikedTrack WHERE userId = ?", new String[]{userId});
            if (cursor.moveToFirst()) {
                do {
                    arr.put(cursor.getString(0));
                } while (cursor.moveToNext());
            }
        } catch (Exception e) {
            Log.e(TAG, "Error fetching liked track ids: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return arr;
    }

    public JSONArray getLikedTracks(String userId) {
        JSONArray arr = new JSONArray();
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            cursor = db.rawQuery(
                    "SELECT t.* FROM Track t " +
                    "INNER JOIN UserLikedTrack lt ON t.id = lt.trackId " +
                    "WHERE lt.userId = ? ORDER BY lt.createdAt DESC",
                    new String[]{userId}
            );
            if (cursor.moveToFirst()) {
                do {
                    arr.put(cursorToTrack(cursor));
                } while (cursor.moveToNext());
            }
        } catch (Exception e) {
            Log.e(TAG, "Error fetching liked tracks: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return arr;
    }

    public boolean setTrackLike(String userId, String trackId, boolean liked) {
        SQLiteDatabase db = getWritableDatabase();
        try {
            if (liked) {
                ContentValues cv = new ContentValues();
                cv.put("id", UUID.randomUUID().toString());
                cv.put("userId", userId);
                cv.put("trackId", trackId);
                cv.put("createdAt", String.valueOf(System.currentTimeMillis()));
                db.insertWithOnConflict("UserLikedTrack", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
            } else {
                db.delete("UserLikedTrack", "userId = ? AND trackId = ?", new String[]{userId, trackId});
            }
            return true;
        } catch (Exception e) {
            Log.e(TAG, "Error toggling like: " + e.getMessage());
            return false;
        }
    }

    public boolean recordListeningHistory(String userId, String trackId) {
        SQLiteDatabase db = getWritableDatabase();
        try {
            ContentValues cv = new ContentValues();
            cv.put("id", UUID.randomUUID().toString());
            cv.put("userId", userId);
            cv.put("trackId", trackId);
            cv.put("listenedAt", String.valueOf(System.currentTimeMillis()));
            db.insert("ListeningHistory", null, cv);

            // Increment playCount
            db.execSQL("UPDATE Track SET playCount = playCount + 1 WHERE id = ?", new String[]{trackId});
            return true;
        } catch (Exception e) {
            Log.e(TAG, "Error recording history: " + e.getMessage());
            return false;
        }
    }

    public JSONArray getRecentlyPlayed(String userId, int limit) {
        JSONArray arr = new JSONArray();
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            cursor = db.rawQuery(
                    "SELECT t.* FROM Track t " +
                    "INNER JOIN ListeningHistory lh ON t.id = lh.trackId " +
                    "WHERE lh.userId = ? ORDER BY lh.listenedAt DESC LIMIT ?",
                    new String[]{userId, String.valueOf(limit > 0 ? limit : 20)}
            );
            if (cursor.moveToFirst()) {
                do {
                    arr.put(cursorToTrack(cursor));
                } while (cursor.moveToNext());
            }
        } catch (Exception e) {
            Log.e(TAG, "Error fetching recent tracks: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return arr;
    }

    public JSONArray getAllPlaylists() {
        JSONArray arr = new JSONArray();
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            cursor = db.rawQuery("SELECT * FROM Playlist ORDER BY createdAt DESC", null);
            if (cursor.moveToFirst()) {
                do {
                    String pId = cursor.getString(cursor.getColumnIndexOrThrow("id"));
                    JSONObject p = new JSONObject();
                    p.put("id", pId);
                    p.put("title", cursor.getString(cursor.getColumnIndexOrThrow("title")));
                    p.put("description", cursor.getString(cursor.getColumnIndexOrThrow("description")));
                    p.put("coverUrl", cursor.getString(cursor.getColumnIndexOrThrow("coverUrl")));
                    p.put("isPublic", cursor.getInt(cursor.getColumnIndexOrThrow("isPublic")) == 1);
                    p.put("createdAt", cursor.getString(cursor.getColumnIndexOrThrow("createdAt")));

                    // Fetch tracks in playlist
                    JSONArray trackObjs = new JSONArray();
                    Cursor tCursor = db.rawQuery(
                            "SELECT t.* FROM Track t " +
                            "INNER JOIN PlaylistTrack pt ON t.id = pt.trackId " +
                            "WHERE pt.playlistId = ? ORDER BY pt.position ASC",
                            new String[]{pId}
                    );
                    if (tCursor.moveToFirst()) {
                        do {
                            trackObjs.put(cursorToTrack(tCursor));
                        } while (tCursor.moveToNext());
                    }
                    tCursor.close();

                    p.put("tracks", trackObjs);
                    arr.put(p);
                } while (cursor.moveToNext());
            }
        } catch (Exception e) {
            Log.e(TAG, "Error fetching playlists: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return arr;
    }

    public JSONObject createPlaylist(String title, String description) {
        SQLiteDatabase db = getWritableDatabase();
        String id = UUID.randomUUID().toString();
        String now = String.valueOf(System.currentTimeMillis());
        ContentValues cv = new ContentValues();
        cv.put("id", id);
        cv.put("title", title);
        cv.put("description", description != null ? description : "");
        cv.put("ownerId", "guest-user-aura");
        cv.put("createdAt", now);
        cv.put("updatedAt", now);
        long res = db.insert("Playlist", null, cv);
        if (res != -1) {
            try {
                JSONObject obj = new JSONObject();
                obj.put("id", id);
                obj.put("title", title);
                obj.put("description", description);
                obj.put("tracks", new JSONArray());
                return obj;
            } catch (Exception ignored) {}
        }
        return null;
    }

    public boolean deletePlaylist(String playlistId) {
        SQLiteDatabase db = getWritableDatabase();
        int rows = db.delete("Playlist", "id = ?", new String[]{playlistId});
        db.delete("PlaylistTrack", "playlistId = ?", new String[]{playlistId});
        return rows > 0;
    }

    public boolean addTrackToPlaylist(String playlistId, String trackId) {
        SQLiteDatabase db = getWritableDatabase();
        try {
            ContentValues cv = new ContentValues();
            cv.put("id", UUID.randomUUID().toString());
            cv.put("playlistId", playlistId);
            cv.put("trackId", trackId);
            cv.put("position", (int) System.currentTimeMillis());
            cv.put("addedAt", String.valueOf(System.currentTimeMillis()));
            db.insertWithOnConflict("PlaylistTrack", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public boolean removeTrackFromPlaylist(String playlistId, String trackId) {
        SQLiteDatabase db = getWritableDatabase();
        int rows = db.delete("PlaylistTrack", "playlistId = ? AND trackId = ?", new String[]{playlistId, trackId});
        return rows > 0;
    }

    public JSONArray getAllAlbums() {
        JSONArray arr = new JSONArray();
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            cursor = db.rawQuery(
                    "SELECT album, artist, artworkUrl, COUNT(*) as trackCount, SUM(duration) as totalDuration " +
                    "FROM Track GROUP BY album, artist ORDER BY album ASC",
                    null
            );
            if (cursor.moveToFirst()) {
                do {
                    JSONObject obj = new JSONObject();
                    obj.put("id", cursor.getString(0));
                    obj.put("title", cursor.getString(0));
                    obj.put("artist", cursor.getString(1));
                    obj.put("artworkUrl", cursor.getString(2));
                    obj.put("trackCount", cursor.getInt(3));
                    obj.put("duration", cursor.getInt(4));
                    arr.put(obj);
                } while (cursor.moveToNext());
            }
        } catch (Exception e) {
            Log.e(TAG, "Error fetching albums: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return arr;
    }

    public JSONArray getAlbumTracks(String albumName) {
        JSONArray arr = new JSONArray();
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            cursor = db.rawQuery("SELECT * FROM Track WHERE album = ? ORDER BY title ASC", new String[]{albumName});
            if (cursor.moveToFirst()) {
                do {
                    arr.put(cursorToTrack(cursor));
                } while (cursor.moveToNext());
            }
        } catch (Exception e) {
            Log.e(TAG, "Error fetching album tracks: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return arr;
    }

    public JSONArray getAllArtists() {
        JSONArray arr = new JSONArray();
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            cursor = db.rawQuery(
                    "SELECT artist, artworkUrl, COUNT(*) as trackCount, COUNT(DISTINCT album) as albumCount " +
                    "FROM Track GROUP BY artist ORDER BY artist ASC",
                    null
            );
            if (cursor.moveToFirst()) {
                do {
                    JSONObject obj = new JSONObject();
                    obj.put("id", cursor.getString(0));
                    obj.put("name", cursor.getString(0));
                    obj.put("avatarUrl", cursor.getString(1));
                    obj.put("trackCount", cursor.getInt(2));
                    obj.put("albumCount", cursor.getInt(3));
                    arr.put(obj);
                } while (cursor.moveToNext());
            }
        } catch (Exception e) {
            Log.e(TAG, "Error fetching artists: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return arr;
    }

    public JSONArray getArtistTracks(String artistName) {
        JSONArray arr = new JSONArray();
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            cursor = db.rawQuery("SELECT * FROM Track WHERE artist = ? ORDER BY title ASC", new String[]{artistName});
            if (cursor.moveToFirst()) {
                do {
                    arr.put(cursorToTrack(cursor));
                } while (cursor.moveToNext());
            }
        } catch (Exception e) {
            Log.e(TAG, "Error fetching artist tracks: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return arr;
    }

    public JSONArray getRecommendations(int limit) {
        JSONArray arr = new JSONArray();
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            cursor = db.rawQuery("SELECT * FROM Track ORDER BY playCount DESC, isLossless DESC LIMIT ?", new String[]{String.valueOf(limit > 0 ? limit : 10)});
            if (cursor.moveToFirst()) {
                do {
                    arr.put(cursorToTrack(cursor));
                } while (cursor.moveToNext());
            }
        } catch (Exception e) {
            Log.e(TAG, "Error fetching recommendations: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return arr;
    }

    public JSONObject searchAll(String query) {
        JSONObject result = new JSONObject();
        try {
            result.put("tracks", getAllTracks(query));
            result.put("albums", new JSONArray());
            result.put("artists", new JSONArray());
        } catch (Exception ignored) {}
        return result;
    }

    public JSONObject getEQPresets() {
        JSONObject result = new JSONObject();
        JSONArray system = new JSONArray();
        JSONArray user = new JSONArray();
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            cursor = db.rawQuery("SELECT * FROM EQPreset ORDER BY isSystem DESC, name ASC", null);
            if (cursor.moveToFirst()) {
                do {
                    JSONObject p = new JSONObject();
                    p.put("id", cursor.getString(cursor.getColumnIndexOrThrow("id")));
                    p.put("name", cursor.getString(cursor.getColumnIndexOrThrow("name")));
                    p.put("isSystem", cursor.getInt(cursor.getColumnIndexOrThrow("isSystem")) == 1);
                    p.put("bands", new JSONArray(cursor.getString(cursor.getColumnIndexOrThrow("bands"))));
                    p.put("bassBoost", cursor.getDouble(cursor.getColumnIndexOrThrow("bassBoost")));
                    p.put("treble", cursor.getDouble(cursor.getColumnIndexOrThrow("treble")));
                    p.put("stereoPan", cursor.getDouble(cursor.getColumnIndexOrThrow("stereoPan")));
                    p.put("reverbLevel", cursor.getDouble(cursor.getColumnIndexOrThrow("reverbLevel")));
                    if (p.getBoolean("isSystem")) {
                        system.put(p);
                    } else {
                        user.put(p);
                    }
                } while (cursor.moveToNext());
            }
            result.put("system", system);
            result.put("user", user);
        } catch (Exception e) {
            Log.e(TAG, "Error fetching EQ presets: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return result;
    }

    public JSONObject saveUserEQPreset(String name, String bandsJson, double bassBoost, double treble, double stereoPan, double reverb) {
        SQLiteDatabase db = getWritableDatabase();
        String id = UUID.randomUUID().toString();
        ContentValues cv = new ContentValues();
        cv.put("id", id);
        cv.put("name", name);
        cv.put("isSystem", 0);
        cv.put("bands", bandsJson);
        cv.put("bassBoost", bassBoost);
        cv.put("treble", treble);
        cv.put("stereoPan", stereoPan);
        cv.put("reverbLevel", reverb);
        cv.put("createdAt", String.valueOf(System.currentTimeMillis()));
        long res = db.insert("EQPreset", null, cv);
        if (res != -1) {
            try {
                JSONObject obj = new JSONObject();
                obj.put("id", id);
                obj.put("name", name);
                obj.put("isSystem", false);
                obj.put("bands", new JSONArray(bandsJson));
                return obj;
            } catch (Exception ignored) {}
        }
        return null;
    }

    public boolean deleteEQPreset(String id) {
        SQLiteDatabase db = getWritableDatabase();
        return db.delete("EQPreset", "id = ? AND isSystem = 0", new String[]{id}) > 0;
    }

    public JSONObject getActiveUser() {
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            cursor = db.rawQuery("SELECT * FROM User LIMIT 1", null);
            if (cursor.moveToFirst()) {
                JSONObject obj = new JSONObject();
                obj.put("id", cursor.getString(cursor.getColumnIndexOrThrow("id")));
                obj.put("email", cursor.getString(cursor.getColumnIndexOrThrow("email")));
                obj.put("name", cursor.getString(cursor.getColumnIndexOrThrow("name")));
                obj.put("avatarUrl", cursor.getString(cursor.getColumnIndexOrThrow("avatarUrl")));
                return obj;
            }
        } catch (Exception e) {
            Log.e(TAG, "Error fetching user: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return null;
    }
}
`;

// 2. Generate AuraEmbeddedServer.java
const embeddedServerCode = `package com.aura.app;

import android.content.Context;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * AURA Android Embedded Local Micro-Server
 *
 * Runs a lightweight, zero-dependency HTTP REST service bound strictly to 127.0.0.1 loopback.
 * Serves the identical API endpoints expected by the React frontend, backed by the persistent
 * SQLite database via AuraDatabaseHelper.
 */
public class AuraEmbeddedServer {

    private static final String TAG = "AuraEmbeddedServer";
    private final Context context;
    private final AuraDatabaseHelper dbHelper;
    private ServerSocket serverSocket;
    private ExecutorService threadPool;
    private volatile boolean isRunning = false;
    private int boundPort = 4000;

    public AuraEmbeddedServer(Context context) {
        this.context = context.getApplicationContext();
        this.dbHelper = AuraDatabaseHelper.getInstance(this.context);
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
                char[] bodyChars = new char[contentLength];
                int read = 0;
                while (read < contentLength) {
                    int r = reader.read(bodyChars, read, contentLength - read);
                    if (r == -1) break;
                    read += r;
                }
                body = new String(bodyChars, 0, read);
            }

            // Handle CORS Preflight
            if ("OPTIONS".equalsIgnoreCase(method)) {
                sendResponse(os, 204, "No Content", "text/plain", "");
                socket.close();
                return;
            }

            // Route request
            String rawPath = fullUri;
            String query = "";
            int qIndex = fullUri.indexOf('?');
            if (qIndex != -1) {
                rawPath = fullUri.substring(0, qIndex);
                query = fullUri.substring(qIndex + 1);
            }

            Map<String, String> queryParams = parseQuery(query);
            HttpResponse response = dispatch(method, rawPath, queryParams, body);
            sendResponse(os, response.statusCode, response.statusText, response.contentType, response.body);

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

        HttpResponse(int code, String text, String type, String body) {
            this.statusCode = code;
            this.statusText = text;
            this.contentType = type;
            this.body = body;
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
                return new HttpResponse(404, "Not Found", "application/json", "{\\"success\\":false}");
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
                return new HttpResponse(400, "Bad Request", "application/json", "{\\"success\\":false}");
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

            // Listening History: GET / POST /api/v1/tracks/me/history
            if ("/api/v1/tracks/me/history".equals(path)) {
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
                    boolean ok = dbHelper.recordListeningHistory("guest-user-aura", trackId);
                    JSONObject res = new JSONObject();
                    res.put("success", ok);
                    return HttpResponse.ok(res);
                }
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

            // --- AUTH ---
            if ("/api/v1/auth/me".equals(path) && "GET".equals(method)) {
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

    private void sendResponse(OutputStream os, int code, String text, String contentType, String body) throws Exception {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        String header = "HTTP/1.1 " + code + " " + text + "\\r\\n" +
                "Content-Type: " + contentType + "\\r\\n" +
                "Content-Length: " + bytes.length + "\\r\\n" +
                "Access-Control-Allow-Origin: *\\r\\n" +
                "Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS\\r\\n" +
                "Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With, Range\\r\\n" +
                "Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length\\r\\n" +
                "Connection: close\\r\\n" +
                "\\r\\n";
        os.write(header.getBytes(StandardCharsets.UTF_8));
        if (bytes.length > 0) {
            os.write(bytes);
        }
        os.flush();
    }
}
`;

fs.writeFileSync(path.join(JAVA_DIR, 'AuraDatabaseHelper.java'), databaseHelperCode, 'utf8');
console.log('✓ Wrote AuraDatabaseHelper.java');

fs.writeFileSync(path.join(JAVA_DIR, 'AuraEmbeddedServer.java'), embeddedServerCode, 'utf8');
console.log('✓ Wrote AuraEmbeddedServer.java');
