import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { ENV } from './config/env.js';
import { errorHandler } from './middleware/error.middleware.js';
import { generalLimiter } from './middleware/ratelimit.middleware.js';

import authRoutes from './routes/auth.routes.js';
import trackRoutes from './routes/track.routes.js';
import playlistRoutes from './routes/playlist.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import aiRoutes from './routes/ai.routes.js';
import roomRoutes from './routes/room.routes.js';
import storageRoutes from './routes/storage.routes.js';
import deviceRoutes from './routes/device.routes.js';
import downloadRoutes from './routes/download.routes.js';
import recommendationRoutes from './routes/recommendation.routes.js';
import settingsRoutes from './routes/settings.routes.js';

export const app = express();

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

export const isAllowedOrigin = (origin?: string | null): boolean => {
  if (!origin) return true; // Native desktop/Tauri IPC, mobile native, curl
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    const protocol = parsed.protocol.toLowerCase();

    // Tauri and Capacitor schemas
    if (protocol === 'tauri:' || protocol === 'capacitor:') return true;
    // Localhost / Loopback origins
    if (host === 'localhost' || host === '127.0.0.1' || host === 'tauri.localhost') return true;

    // Configured client URL
    if (ENV.CLIENT_URL) {
      try {
        const clientParsed = new URL(ENV.CLIENT_URL);
        if (clientParsed.origin.toLowerCase() === parsed.origin.toLowerCase()) return true;
      } catch {}
    }
    return false;
  } catch {
    return false;
  }
};

app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        return callback(null, true);
      }
      return callback(new Error('CORS_ORIGIN_DENIED: Unauthorized cross-origin request.'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Range'],
    exposedHeaders: ['Content-Range', 'Accept-Ranges', 'Content-Length'],
  })
);

// Host Header Validation to prevent DNS Rebinding on local port
app.use((req, res, next) => {
  const host = req.headers.host || '';
  const cleanHost = host.split(':')[0].toLowerCase();
  const allowedHosts = new Set(['localhost', '127.0.0.1', 'tauri.localhost']);
  if (ENV.CLIENT_URL) {
    try {
      allowedHosts.add(new URL(ENV.CLIENT_URL).hostname.toLowerCase());
    } catch {}
  }

  if (allowedHosts.has(cleanHost) || !host) {
    return next();
  }

  return res.status(403).json({
    success: false,
    error: { code: 'HOST_INVALID', message: 'Forbidden: Invalid Host header for local backend.' },
  });
});

app.use(morgan('dev'));
app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Apply general rate limiting to all API routes
app.use('/api/', generalLimiter);

// Healthcheck
app.get('/api/v1/health', (_req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/tracks', trackRoutes);
app.use('/api/v1/playlists', playlistRoutes);
app.use('/api/v1/analytics', analyticsRoutes);
app.use('/api/v1/ai', aiRoutes);
app.use('/api/v1/rooms', roomRoutes);
app.use('/api/v1/storage', storageRoutes);
app.use('/api/v1/devices', deviceRoutes);
app.use('/api/v1/downloads', downloadRoutes);
app.use('/api/v1/recommendations', recommendationRoutes);
app.use('/api/v1/settings', settingsRoutes);

// Error handling middleware (must be last)
app.use(errorHandler);
