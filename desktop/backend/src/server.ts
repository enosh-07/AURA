import http from 'http';
import { Server } from 'socket.io';
import { app, isAllowedOrigin } from './app.js';
import { ENV, validateEnv } from './config/env.js';
import { setupRoomSocket } from './sockets/room.socket.js';
import { setupDeviceSocket } from './sockets/device.socket.js';
import { settingsService } from './services/settings.service.js';

// Validate environment on boot
const envStatus = validateEnv();
if (!envStatus.valid) {
  console.warn('⚠️  Configuration warnings:');
  envStatus.warnings.forEach((w) => console.warn(`   • ${w}`));
}

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        return callback(null, true);
      }
      return callback(new Error('SOCKET_ORIGIN_DENIED'));
    },
    credentials: true,
  },
});

setupRoomSocket(io);
setupDeviceSocket(io);

// Seed system presets on startup (idempotent)
settingsService.seedSystemPresets().catch((err) => {
  console.warn('⚠️  System preset seeding failed:', err.message);
});

import { registerSocketIO, startOAuthLoopbackServer } from './services/oauthLoopback.service.js';

registerSocketIO(io);

// Start loopback bridge on port 3000 to intercept OAuth redirects in Desktop mode
startOAuthLoopbackServer(3000);

// Bind to loopback interface explicitly for desktop security
const BIND_HOST = process.env.HOST || '127.0.0.1';

server.listen(ENV.PORT, BIND_HOST, () => {
  console.log(`⚡ AURA Backend running securely on http://${BIND_HOST}:${ENV.PORT}`);
  console.log(`🚀 API Base URL: http://${BIND_HOST}:${ENV.PORT}/api/v1`);
  console.log(`📡 WebSocket Gateway: ws://${BIND_HOST}:${ENV.PORT}/ws`);
  console.log(`🤖 AI Provider: ${ENV.AI_PROVIDER}`);
  console.log(`💾 Storage Provider: ${ENV.STORAGE_PROVIDER}`);
  console.log(`⚡ Supabase: ${ENV.SUPABASE_URL ? 'Configured' : 'Local Fallback'}`);
});
export { server, io };

