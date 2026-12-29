const fs = require('fs');

const dbHelperPath = 'C:/Users/benos/Desktop/AURA-Mobile/android/app/src/main/java/com/aura/app/AuraDatabaseHelper.java';
let dbHelper = fs.readFileSync(dbHelperPath, 'utf8');

if (!dbHelper.includes('getSimilarTracks(')) {
  const target = 'public JSONArray getRecommendations(int limit) {';
  const method = `    public JSONArray getSimilarTracks(String trackId, int limit) {
        JSONArray arr = new JSONArray();
        SQLiteDatabase db = getReadableDatabase();
        Cursor cursor = null;
        try {
            String artist = null;
            String genre = null;
            cursor = db.rawQuery("SELECT artist, genre FROM Track WHERE id = ? LIMIT 1", new String[]{trackId});
            if (cursor.moveToFirst()) {
                artist = cursor.getString(0);
                genre = cursor.getString(1);
            }
            cursor.close();
            cursor = null;

            if (artist != null || genre != null) {
                cursor = db.rawQuery(
                    "SELECT * FROM Track WHERE (artist = ? OR genre = ?) AND id != ? ORDER BY playCount DESC, isLossless DESC LIMIT ?",
                    new String[]{artist != null ? artist : "", genre != null ? genre : "", trackId, String.valueOf(limit > 0 ? limit : 6)}
                );
                if (cursor.moveToFirst()) {
                    do {
                        arr.put(cursorToTrack(cursor));
                    } while (cursor.moveToNext());
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "Error fetching similar tracks: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        if (arr.length() == 0) {
            return getRecommendations(limit);
        }
        return arr;
    }

    `;
  dbHelper = dbHelper.replace(target, method + target);
  fs.writeFileSync(dbHelperPath, dbHelper, 'utf8');
  console.log('Successfully patched AuraDatabaseHelper.java with getSimilarTracks');
} else {
  console.log('AuraDatabaseHelper already has getSimilarTracks');
}

const serverPath = 'C:/Users/benos/Desktop/AURA-Mobile/android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java';
let server = fs.readFileSync(serverPath, 'utf8');

if (!server.includes('/recommendations/similar/')) {
  const target = '// --- SEARCH ---';
  const route = `            if (path.startsWith("/api/v1/recommendations/similar/") && "GET".equals(method)) {
                String trackId = path.substring("/api/v1/recommendations/similar/".length());
                int limit = 6;
                if (query.get("limit") != null) {
                    try { limit = Integer.parseInt(query.get("limit")); } catch (Exception ignored) {}
                }
                JSONArray similar = dbHelper.getSimilarTracks(trackId, limit);
                JSONObject res = new JSONObject();
                res.put("success", true);
                res.put("data", similar);
                return HttpResponse.ok(res);
            }

            `;
  server = server.replace(target, route + target);
  fs.writeFileSync(serverPath, server, 'utf8');
  console.log('Successfully patched AuraEmbeddedServer.java with /recommendations/similar/ route');
} else {
  console.log('AuraEmbeddedServer already has /recommendations/similar/ route');
}
