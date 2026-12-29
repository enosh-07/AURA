const fs = require('fs');
const path = require('path');

const MOBILE_ROOT = 'C:/Users/benos/Desktop/AURA-Mobile';
const out = {};

// 1. Module boundaries & Platform Abstraction
out.platform = (() => {
  const platPath = path.join(MOBILE_ROOT, 'src/platform');
  const files = fs.readdirSync(platPath);
  const tauriImports = [];
  const capImports = [];
  files.forEach(f => {
    if (f.endsWith('.ts')) {
      const c = fs.readFileSync(path.join(platPath, f), 'utf8');
      if (c.includes('@tauri-apps')) tauriImports.push({ file: f, matches: c.match(/@tauri-apps\/[a-z0-9\-]+/g) });
      if (c.includes('@capacitor') || c.includes('@capgo') || c.includes('@capawesome')) {
        capImports.push({ file: f, matches: c.match(/@(capacitor|capgo|capawesome)\/[a-z0-9\-]+/g) });
      }
    }
  });
  return { files, tauriImports, capImports };
})();

// 2. Provider adapters & Stream Resolver
out.streamResolver = (() => {
  const engine = fs.readFileSync(path.join(MOBILE_ROOT, 'src/audio/AudioEngine.ts'), 'utf8');
  const api = fs.readFileSync(path.join(MOBILE_ROOT, 'src/services/apiClient.ts'), 'utf8');
  const server = fs.readFileSync(path.join(MOBILE_ROOT, 'android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java'), 'utf8');

  return {
    engineSaavnHandling: engine.includes('isJioSaavn') && engine.includes('_320.mp4'),
    engineItunesHandling: engine.includes('isItunes') && engine.includes('previewUrl'),
    engineFlacHandling: engine.includes('isFlac'),
    serverRoutes: [...server.matchAll(/if \("([^"]+)"\.equals\(path\)/g)].map(m => m[1]),
    serverPrefixRoutes: [...server.matchAll(/if \(path\.startsWith\("([^"]+)"\)/g)].map(m => m[1]),
  };
})();

// 3. Media3 & ExoPlayer
out.media3 = (() => {
  const service = fs.readFileSync(path.join(MOBILE_ROOT, 'android/app/src/main/java/com/aura/app/AuraPlaybackService.java'), 'utf8');
  const plugin = fs.readFileSync(path.join(MOBILE_ROOT, 'android/app/src/main/java/com/aura/app/AuraExoPlayerPlugin.java'), 'utf8');

  return {
    hasWakeLock: service.includes('WAKE_MODE_NETWORK'),
    hasAudioAttributes: service.includes('AUDIO_CONTENT_TYPE_MUSIC') && service.includes('USAGE_MEDIA'),
    hasBecomingNoisy: service.includes('setHandleAudioBecomingNoisy(true)'),
    loadControlDurations: service.match(/setBufferDurationsMs\([^)]+\)/s)?.[0],
    pluginMethods: [...plugin.matchAll(/@PluginMethod\s+public void ([a-zA-Z0-9_]+)\(PluginCall call\)/g)].map(m => m[1]),
    hasSpatializer: plugin.includes('Spatializer'),
    hasAudioFormatNotification: plugin.includes('notifyAudioFormat'),
  };
})();

// 4. SQLite Schema & Migrations
out.sqlite = (() => {
  const db = fs.readFileSync(path.join(MOBILE_ROOT, 'android/app/src/main/java/com/aura/app/AuraDatabaseHelper.java'), 'utf8');
  const version = db.match(/DATABASE_VERSION = (\d+);/)?.[1];
  const tables = [...db.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?([a-zA-Z0-9_]+)/g)].map(m => m[1]);
  const hasOnUpgrade = db.includes('public void onUpgrade');
  const upgradeBody = db.match(/public void onUpgrade\([^)]*\)\s*\{([^}]+)\}/s)?.[1]?.trim();

  return {
    databaseVersion: version,
    tables: [...new Set(tables)],
    hasOnUpgrade,
    upgradeLogic: upgradeBody,
  };
})();

// 5. Offline downloads
out.downloads = (() => {
  const dl = fs.readFileSync(path.join(MOBILE_ROOT, 'src/platform/downloads.ts'), 'utf8');
  const store = fs.readFileSync(path.join(MOBILE_ROOT, 'src/stores/useDownloadStore.ts'), 'utf8');

  return {
    storageDirectory: dl.match(/Directory\.([A-Za-z0-9_]+)/g),
    hasLocalPlaybackUrl: dl.includes('getLocalPlaybackUrl'),
    hasBatchDownload: store.includes('downloadBatch'),
    hasStorageQuotaTracking: dl.includes('getStorageUsage') || store.includes('storageUsage'),
  };
})();

// 6. Build & Release Signing
out.buildConfig = (() => {
  const gradle = fs.readFileSync(path.join(MOBILE_ROOT, 'android/app/build.gradle'), 'utf8');
  const vars = fs.readFileSync(path.join(MOBILE_ROOT, 'android/variables.gradle'), 'utf8');

  return {
    minSdkVersion: vars.match(/minSdkVersion = (\d+)/)?.[1],
    targetSdkVersion: vars.match(/targetSdkVersion = (\d+)/)?.[1],
    compileSdkVersion: vars.match(/compileSdkVersion = (\d+)/)?.[1],
    hasReleaseSigningConfig: gradle.includes('signingConfigs') && gradle.includes('release {'),
    isMinifyEnabled: gradle.includes('minifyEnabled true'),
    isShrinkResourcesEnabled: gradle.includes('shrinkResources true'),
  };
})();

fs.writeFileSync('C:/Users/benos/Desktop/AURA/scripts/deep-audit-results.json', JSON.stringify(out, null, 2), 'utf8');
console.log('Deep audit collection complete.');
