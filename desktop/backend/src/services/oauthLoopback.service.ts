import http from 'http';

interface PendingOAuth {
  hash?: string;
  query?: string;
  timestamp: number;
}

let pendingOAuth: PendingOAuth | null = null;
let ioInstance: any = null;

export function registerSocketIO(io: any) {
  ioInstance = io;
}

export function setPendingOAuthPayload(payload: { hash?: string; query?: string }) {
  pendingOAuth = {
    ...payload,
    timestamp: Date.now(),
  };

  if (ioInstance) {
    try {
      ioInstance.emit('auth:oauth-callback', payload);
    } catch (e) {
      console.warn('⚠️  Failed to emit auth:oauth-callback via Socket.IO:', e);
    }
  }
}

export function getPendingOAuthPayload(): { hash?: string; query?: string } | null {
  if (!pendingOAuth) return null;

  // Expire after 3 minutes
  if (Date.now() - pendingOAuth.timestamp > 3 * 60 * 1000) {
    pendingOAuth = null;
    return null;
  }

  const data = { hash: pendingOAuth.hash, query: pendingOAuth.query };
  pendingOAuth = null; // consume once
  return data;
}

/**
 * Returns the HTML page served when the browser redirects to http://localhost:3000
 */
function getCallbackHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AURA — Authentication Successful</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #0a0908;
      color: #f4eee8;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 24px;
    }
    .card {
      background: rgba(26, 25, 23, 0.9);
      border: 1px solid rgba(0, 242, 254, 0.3);
      border-radius: 24px;
      padding: 44px 32px;
      max-width: 440px;
      width: 100%;
      text-align: center;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.8), 0 0 80px rgba(0, 242, 254, 0.2);
    }
    .badge {
      width: 72px;
      height: 72px;
      margin: 0 auto 20px;
      background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%);
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #000;
      font-weight: 900;
      font-size: 28px;
      box-shadow: 0 0 35px rgba(0, 242, 254, 0.5);
    }
    h1 {
      font-size: 24px;
      font-weight: 700;
      margin-bottom: 8px;
      background: linear-gradient(to right, #ffffff, #00f2fe);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    .status {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 16px;
      border-radius: 999px;
      background: rgba(0, 242, 254, 0.12);
      border: 1px solid rgba(0, 242, 254, 0.3);
      color: #00f2fe;
      font-size: 13px;
      font-weight: 600;
      margin: 16px 0 20px;
    }
    p {
      font-size: 14px;
      color: #a1a1aa;
      line-height: 1.6;
      margin-bottom: 28px;
    }
    .btn {
      display: block;
      width: 100%;
      padding: 14px 24px;
      background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%);
      color: #000;
      font-weight: 700;
      font-size: 14px;
      border-radius: 12px;
      text-decoration: none;
      transition: all 0.2s ease;
      cursor: pointer;
      border: none;
      box-shadow: 0 4px 20px rgba(0, 242, 254, 0.35);
    }
    .btn:hover {
      opacity: 0.92;
      transform: translateY(-1px);
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">A</div>
    <h1>Authentication Successful</h1>
    <div class="status">⚡ Connected to AURA</div>
    <p id="msg">Your Google account has been verified. Redirecting you back to the AURA desktop player...</p>
    <a id="open-btn" class="btn" href="#">Return to AURA</a>
  </div>

  <script>
    const hash = window.location.hash || '';
    const query = window.location.search || '';
    const deepLinkUrl = 'aura://auth/callback' + hash + (query ? (hash ? '&' : '?') + query.slice(1) : '');

    const btn = document.getElementById('open-btn');
    btn.href = deepLinkUrl;

    // Send the OAuth payload to the running AURA backend on port 4000
    fetch('http://127.0.0.1:4000/api/v1/auth/oauth-callback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hash, query })
    })
    .then(() => {
      document.getElementById('msg').innerText = 'Session transferred to AURA! You can return to the desktop player.';
    })
    .catch((err) => {
      console.warn('Backend bridge notify failed:', err);
    });

    // Attempt to invoke the native deep link directly
    window.location.href = deepLinkUrl;

    // Close window after a short delay if browser permits
    setTimeout(() => {
      try { window.close(); } catch {}
    }, 3000);
  </script>
</body>
</html>`;
}

/**
 * Starts a loopback HTTP listener on port 3000 to catch Supabase/OAuth redirects.
 * If port 3000 is occupied (e.g., by Vite dev server), fails gracefully.
 */
export function startOAuthLoopbackServer(port = 3000): http.Server | null {
  try {
    const loopback = http.createServer((req, res) => {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(getCallbackHtml());
    });

    loopback.on('error', (err: any) => {
      if (err.code === 'EADDRINUSE') {
        console.log(`ℹ️  Port ${port} in use (e.g., Vite dev server active). OAuth loopback on ${port} bypassed.`);
      } else {
        console.warn(`⚠️  OAuth loopback server warning on port ${port}:`, err.message);
      }
    });

    loopback.listen(port, '127.0.0.1', () => {
      console.log(`🔑 OAuth Loopback Bridge listening on http://127.0.0.1:${port} (ready for Google/Supabase redirects)`);
    });

    return loopback;
  } catch (err: any) {
    console.warn(`⚠️  Could not start OAuth loopback server on port ${port}:`, err.message);
    return null;
  }
}
