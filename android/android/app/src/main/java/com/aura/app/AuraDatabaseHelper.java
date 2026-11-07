package com.aura.app;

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
 * Manages the local SQLite database (`dev.db`) located in the application sandbox.
 * Table schemas match the AURA Prisma schema for conceptual and functional parity
 * with the desktop database.
 */
public class AuraDatabaseHelper extends SQLiteOpenHelper {

    private static final String TAG = "AuraDatabaseHelper";
    public static final String DATABASE_NAME = "dev.db";
    private static final int DATABASE_VERSION = 4;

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
    public void onOpen(SQLiteDatabase db) {
        super.onOpen(db);
        // Idempotently purge fabricated demo tracks so they never persist in production
        try {
            db.execSQL("DELETE FROM Track WHERE id LIKE 'track-sample-%'");
            db.execSQL("DELETE FROM ListeningHistory WHERE trackId LIKE 'track-sample-%'");
            db.execSQL("DELETE FROM UserLikedTrack WHERE trackId LIKE 'track-sample-%'");
            db.execSQL("DELETE FROM PlaylistTrack WHERE trackId LIKE 'track-sample-%'");
        } catch (Exception ignored) {}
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

        // Structured ListeningEvent queue table (offline-resilient)
        db.execSQL("CREATE TABLE IF NOT EXISTS ListeningEvent (" +
                "id TEXT PRIMARY KEY, " +
                "userId TEXT NOT NULL, " +
                "trackId TEXT, " +
                "canonicalTrackId TEXT, " +
                "eventType TEXT NOT NULL, " +
                "eventTimestamp TEXT NOT NULL, " +
                "sessionId TEXT, " +
                "positionMs INTEGER DEFAULT 0, " +
                "durationMs INTEGER DEFAULT 0, " +
                "completionPercentage REAL DEFAULT 0.0, " +
                "sourceSurface TEXT, " +
                "recommendationId TEXT, " +
                "metadata TEXT" +
                ");");

        // UserTasteProfile table
        db.execSQL("CREATE TABLE IF NOT EXISTS UserTasteProfile (" +
                "userId TEXT PRIMARY KEY, " +
                "genresJson TEXT, " +
                "artistsJson TEXT, " +
                "languagesJson TEXT, " +
                "moodsJson TEXT, " +
                "shortTermJson TEXT, " +
                "longTermJson TEXT, " +
                "explorationPreference REAL DEFAULT 0.35, " +
                "version INTEGER DEFAULT 1, " +
                "updatedAt TEXT NOT NULL" +
                ");");

        // RecommendationFeedback table
        db.execSQL("CREATE TABLE IF NOT EXISTS RecommendationFeedback (" +
                "id TEXT PRIMARY KEY, " +
                "userId TEXT NOT NULL, " +
                "recommendationId TEXT NOT NULL, " +
                "canonicalTrackId TEXT NOT NULL, " +
                "feedbackType TEXT NOT NULL, " +
                "createdAt TEXT NOT NULL" +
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
        if (oldVersion < 4) {
            try {
                db.execSQL("DELETE FROM Track WHERE id LIKE 'track-sample-%'");
                db.execSQL("DELETE FROM ListeningHistory WHERE trackId LIKE 'track-sample-%'");
                db.execSQL("DELETE FROM UserLikedTrack WHERE trackId LIKE 'track-sample-%'");
                db.execSQL("DELETE FROM PlaylistTrack WHERE trackId LIKE 'track-sample-%'");
            } catch (Exception ignored) {}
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
        // Real-time catalog & listening history populate genuine user tracks. No fake demo tracks seeded.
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

    public void upsertTrack(String id, String title, String artist, String album, int duration, String genre, String artworkUrl, String audioUrl, int isLossless, String tier) {
        if (id == null || id.isEmpty() || id.startsWith("track-sample-")) return;
        SQLiteDatabase db = getWritableDatabase();
        try {
            ContentValues cv = new ContentValues();
            cv.put("id", id);
            cv.put("title", title != null ? title : "Unknown Title");
            cv.put("artist", artist != null ? artist : "Unknown Artist");
            cv.put("album", album != null ? album : "");
            cv.put("duration", duration > 0 ? duration : 0);
            cv.put("genre", genre != null ? genre : "");
            cv.put("artworkUrl", artworkUrl != null ? artworkUrl : "");
            cv.put("audioFileUrl", audioUrl != null ? audioUrl : "");
            cv.put("isLossless", isLossless);
            cv.put("qualityTier", tier != null ? tier : "STANDARD");
            cv.put("createdAt", String.valueOf(System.currentTimeMillis()));
            db.insertWithOnConflict("Track", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
        } catch (Exception e) {
            Log.e(TAG, "Error upserting track: " + e.getMessage());
        }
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
                cursor = db.rawQuery("SELECT * FROM Track WHERE (title LIKE ? OR artist LIKE ? OR album LIKE ?) AND id NOT LIKE 'track-sample-%' ORDER BY createdAt DESC", new String[]{term, term, term});
            } else {
                cursor = db.rawQuery("SELECT * FROM Track WHERE id NOT LIKE 'track-sample-%' ORDER BY createdAt DESC", null);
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
        if (trackId == null || trackId.isEmpty() || trackId.startsWith("track-sample-")) return false;
        SQLiteDatabase db = getWritableDatabase();
        try {
            ContentValues cv = new ContentValues();
            cv.put("id", UUID.randomUUID().toString());
            cv.put("userId", userId != null && !userId.isEmpty() ? userId : "guest-user-aura");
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
            // Group by track to deduplicate consecutive/repeated plays, ordered by latest playback timestamp
            cursor = db.rawQuery(
                    "SELECT t.*, MAX(CAST(lh.listenedAt AS INTEGER)) AS latestPlay " +
                    "FROM Track t " +
                    "INNER JOIN ListeningHistory lh ON t.id = lh.trackId " +
                    "WHERE lh.userId = ? AND t.id NOT LIKE 'track-sample-%' " +
                    "GROUP BY t.id " +
                    "ORDER BY latestPlay DESC " +
                    "LIMIT ?",
                    new String[]{userId != null && !userId.isEmpty() ? userId : "guest-user-aura", String.valueOf(limit > 0 ? limit : 20)}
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
            cursor = db.rawQuery("SELECT * FROM Track WHERE id NOT LIKE 'track-sample-%' ORDER BY playCount DESC, isLossless DESC LIMIT ?", new String[]{String.valueOf(limit > 0 ? limit : 10)});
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
