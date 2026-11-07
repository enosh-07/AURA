# Cloudflare R2 & Sentry Production Deployment Guide

**Target Repository:** AURA Music Player (`c:\Users\benos\Desktop\AURA`)  
**Scope:** Lossless Audio Object Storage, CDN Distribution, and Production Crash Monitoring.

---

## 1. Cloudflare R2 Overview

AURA utilizes Cloudflare R2 for zero-egress fee storage of lossless FLAC, Ogg Opus, AAC, and album artwork. When credentials are not provided or in local desktop mode, the app seamlessly falls back to `backend/storage/` via `LocalStorageProvider`.

---

## 2. Cloudflare R2 Setup Steps

### Step 1: Create R2 Buckets
Log in to the [Cloudflare Dashboard](https://dash.cloudflare.com/) and navigate to **R2**:
1. Click **Create bucket**.
2. Create two buckets:
   - `aura-audio` (for audio files: FLAC, MP3, Opus, WAV)
   - `aura-artwork` (for album artwork and artist images)
3. Set bucket location to **Automatic**.

### Step 2: Generate R2 API Tokens
1. In Cloudflare R2 dashboard, click **Manage R2 API Tokens** > **Create API Token**.
2. Set permissions to **Object Read & Write**.
3. Apply to **All buckets** (or restrict specifically to `aura-audio` and `aura-artwork`).
4. Save the generated credentials:
   - **Account ID**
   - **Access Key ID**
   - **Secret Access Key**

### Step 3: Configure CORS on R2 Buckets
To support byte-range audio streaming (HTTP 206) in browsers and WebViews, apply the following CORS rule to the `aura-audio` bucket:

```json
[
  {
    "AllowedOrigins": [
      "https://aura.audio",
      "https://*.aura.audio",
      "http://localhost:3000",
      "https://tauri.localhost",
      "https://aura.app"
    ],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": [
      "Range",
      "Content-Type",
      "Authorization",
      "X-Requested-With"
    ],
    "ExposeHeaders": [
      "Content-Range",
      "Accept-Ranges",
      "Content-Length",
      "ETag",
      "X-Audio-Codec",
      "X-Audio-Quality-Tier",
      "X-Audio-Bit-Depth",
      "X-Audio-Sample-Rate",
      "X-Audio-Lossless"
    ],
    "MaxAgeSeconds": 3600
  }
]
```

### Step 4: Configure Public Domain (Optional but Recommended)
In bucket settings:
- Connect a custom domain (e.g. `https://media.aura.audio`) or enable the R2 Dev Subdomain.
- Add cache control:
  - Audio: `public, max-age=86400, stale-while-revalidate=604800`
  - Artwork: `public, max-age=31536000, immutable`

---

## 3. Environment Variables Configuration

In your production `.env` (or backend `.env.local`):

```bash
# Set storage provider to r2
STORAGE_PROVIDER=r2

# Cloudflare Account ID & Endpoint
R2_ACCOUNT_ID=your-cloudflare-account-id
R2_ENDPOINT=https://your-cloudflare-account-id.r2.cloudflarestorage.com

# Access Keys (Keep private — SERVER ONLY)
R2_ACCESS_KEY_ID=your-r2-access-key-id
R2_SECRET_ACCESS_KEY=your-r2-secret-access-key

# Buckets
R2_BUCKET_AUDIO=aura-audio
R2_BUCKET_ARTWORK=aura-artwork

# Public CDN domain
R2_PUBLIC_DOMAIN=https://media.aura.audio
```

---

## 4. Sentry Production Crash Monitoring

AURA has `@sentry/react` integrated with strict privacy redaction:
- 0% Session Replay (strictly disabled).
- Local file path scrubbing (`[REDACTED_USER]`).
- Auth token and query credential scrubbing.
- Audio blob object URLs and base64 audio redaction.

### Enabling Sentry:
Add your Sentry project DSN to your frontend environment or `.env.local`:

```bash
VITE_SENTRY_DSN=https://<public_key>@<host>/<project_id>
```

When `VITE_SENTRY_DSN` is empty or omitted, Sentry stays completely inactive without console errors or overhead.

---

## 5. Automated Verification

Run the automated verification suite anytime:

```bash
npm run verify:cloud
```

To run the full storage acceptance suite:

```bash
npx tsx backend/test-storage-r2.ts
```

To run the Sentry privacy redaction suite:

```bash
npx tsx test-sentry-integration.ts
```
