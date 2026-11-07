# AURA MOBILE — API CONTRACT SPECIFICATION

**Document Reference:** `AURA_API_CONTRACTS.md`  
**Classification:** REST API & IPC Network Contract Specification  
**Version:** 1.2.0  
**Target Environments:** Android Loopback Server (`127.0.0.1:4000`), Desktop Express Server, External CDNs  

---

## 1. EMBEDDED LOCAL REST CONTRACTS (`http://127.0.0.1:4000/api/v1`)

### 1.1 System Health
* **Method:** `GET`
* **Path:** `/health` or `/api/v1/health`
* **Headers Required:** None (Public)
* **Response (200 OK):**
```json
{
  "status": "ok",
  "service": "AURA-Embedded-MicroServer",
  "version": "1.0.1",
  "platform": "Android",
  "database": "SQLite-Sandboxed",
  "timestamp": 1730958000000
}
```

---

### 1.2 Online Catalogue Search
* **Method:** `GET`
* **Path:** `/api/v1/tracks/online/search`
* **Headers Required:** None (Public)
* **Query Parameters:**
  - `q` (string, required): Search query (e.g., `Anirudh`, `Blinding Lights`).
  - `language` (string, optional): Regional language filter (e.g., `tamil`, `hindi`, `english`).
  - `limit` (integer, optional, default: 30): Max items to return.
* **Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "tracks": [
      {
        "id": "saavn_179_1be373323edc90024d93873d85f644ec",
        "title": "Chaleya",
        "artist": "Anirudh Ravichander, Arijit Singh, Shilpa Rao",
        "album": "Jawan",
        "duration": 200,
        "artwork": "https://c.saavncdn.com/179/Jawan-Hindi-2023-500x500.jpg",
        "audioUrl": "http://127.0.0.1:4000/api/v1/tracks/online/saavn_179_1be373323edc90024d93873d85f644ec/stream",
        "codec": "AAC",
        "bitrate": 320,
        "qualityTier": "HIGH",
        "isOnline": true
      }
    ],
    "artists": [
      {
        "id": "artist_anirudh",
        "name": "Anirudh Ravichander",
        "artwork": "https://c.saavncdn.com/artists/Anirudh_Ravichander_500x500.jpg"
      }
    ],
    "albums": [
      {
        "id": "album_jawan",
        "title": "Jawan",
        "artist": "Anirudh Ravichander",
        "artwork": "https://c.saavncdn.com/179/Jawan-Hindi-2023-500x500.jpg",
        "year": "2023"
      }
    ]
  }
}
```

---

### 1.3 Online Audio Stream Resolution & Handoff
* **Method:** `GET`
* **Path:** `/api/v1/tracks/online/:id/stream`
* **Headers Required:** None (Public)
* **Query Parameters:**
  - `tier` (string, optional, enum: `LOW`, `STANDARD`, `HIGH`, default: `HIGH`).
* **Response (302 Found):**
  - **Headers:**  
    `Location: https://aac.saavncdn.com/179/1be373323edc90024d93873d85f644ec_320.mp4`  
    `Cache-Control: public, max-age=14400`
* **Error Response (404 Not Found):**
```json
{
  "success": false,
  "error": {
    "code": "STREAM_NOT_FOUND",
    "message": "Full-length audio master could not be resolved for ID: itunes_9999"
  }
}
```

---

### 1.4 Deep Artist Discography
* **Method:** `GET`
* **Path:** `/api/v1/tracks/online/artist/:id`
* **Headers Required:** None (Public)
* **Query Parameters:**
  - `page` (integer, default: 1)
  - `limit` (integer, default: 50)
* **Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "artist_id": "artist_the_weeknd",
    "artist_name": "The Weeknd",
    "bio": "Abel Makkonen Tesfaye is a Canadian singer and songwriter.",
    "top_tracks": [ ... ],
    "albums": [ ... ],
    "singles": [ ... ],
    "collaborations": [ ... ],
    "pagination": {
      "current_page": 1,
      "has_more": true,
      "total_tracks_indexed": 142
    }
  }
}
```

---

### 1.5 Custom Playlists Management
* **Method:** `POST`
* **Path:** `/api/v1/playlists`
* **Headers Required:**  
  `X-Aura-Loopback-Token: <valid_secure_token>`  
  `Content-Type: application/json`
* **Request Body:**
```json
{
  "title": "Night Drive Instrumental",
  "description": "Synthwave and ambient tracks for night driving.",
  "isPublic": false
}
```
* **Response (201 Created):**
```json
{
  "success": true,
  "data": {
    "id": "pl_e91b29a1-54c3-4f9e-a890",
    "title": "Night Drive Instrumental",
    "description": "Synthwave and ambient tracks for night driving.",
    "coverUrl": null,
    "createdAt": "2026-11-07T05:30:00.000Z"
  }
}
```

---

## 2. EXTERNAL PROVIDER CONTRACTS

### 2.1 JioSaavn Search API
* **URL:** `https://www.jiosaavn.com/api.php`
* **Params:** `__call=search.getResults&_format=json&_marker=0&api_version=4&n=50&p=1&q=<query>`
* **Response Structure:** `{ "results": [ { "id": "...", "song": "...", "encrypted_media_url": "...", "more_info": { ... } } ] }`

### 2.2 LRCLIB Timed Lyrics API
* **Strict Lookup:** `https://lrclib.net/api/get?track_name=<title>&artist_name=<artist>&duration=<sec>`
* **Fallback Search:** `https://lrclib.net/api/search?q=<title>+<artist>`
* **Response Structure:** `{ "syncedLyrics": "[00:12.34] line text...", "plainLyrics": "...", "instrumental": false }`
