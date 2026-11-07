const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const results = {};

function inspect(name, fn) {
  try {
    results[name] = fn();
  } catch (err) {
    results[name] = { error: err.message, stack: err.stack };
  }
}

const AURA_ROOT = 'C:/Users/benos/Desktop/AURA';
const MOBILE_ROOT = 'C:/Users/benos/Desktop/AURA-Mobile';

// 1. Monorepo vs Mobile Root comparison
inspect('structureComparison', () => {
  const auraDirs = fs.readdirSync(AURA_ROOT);
  const mobileDirs = fs.readdirSync(MOBILE_ROOT);
  const auraAndroidSrc = fs.existsSync(path.join(AURA_ROOT, 'android/src'));
  const mobileSrc = fs.existsSync(path.join(MOBILE_ROOT, 'src'));
  return {
    auraRootFiles: auraDirs,
    mobileRootFiles: mobileDirs,
    auraHasAndroidSubdir: fs.existsSync(path.join(AURA_ROOT, 'android')),
    auraHasDesktopSubdir: fs.existsSync(path.join(AURA_ROOT, 'desktop')),
    auraHasBackendSubdir: fs.existsSync(path.join(AURA_ROOT, 'backend')),
  };
});

// 2. Package.json dependencies audit
inspect('packageAudit', () => {
  const mobilePkg = JSON.parse(fs.readFileSync(path.join(MOBILE_ROOT, 'package.json'), 'utf8'));
  const tauriDeps = Object.keys(mobilePkg.dependencies).filter(k => k.includes('tauri'));
  const capDeps = Object.keys(mobilePkg.dependencies).filter(k => k.includes('capacitor') || k.includes('capawesome') || k.includes('capgo'));
  return {
    mobileDependenciesCount: Object.keys(mobilePkg.dependencies).length,
    tauriInMobileDependencies: tauriDeps,
    capacitorDependencies: capDeps,
    scripts: mobilePkg.scripts,
  };
});

// 3. Native Android manifest & gradle audit
inspect('androidNativeAudit', () => {
  const manifestPath = path.join(MOBILE_ROOT, 'android/app/src/main/AndroidManifest.xml');
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  const buildGradle = fs.readFileSync(path.join(MOBILE_ROOT, 'android/app/build.gradle'), 'utf8');
  const serverPath = path.join(MOBILE_ROOT, 'android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java');
  const serverExists = fs.existsSync(serverPath);
  const servicePath = path.join(MOBILE_ROOT, 'android/app/src/main/java/com/aura/app/AuraPlaybackService.java');
  const serviceExists = fs.existsSync(servicePath);
  const dbHelperPath = path.join(MOBILE_ROOT, 'android/app/src/main/java/com/aura/app/AuraDatabaseHelper.java');
  const dbHelperExists = fs.existsSync(dbHelperPath);
  const exoPluginPath = path.join(MOBILE_ROOT, 'android/app/src/main/java/com/aura/app/AuraExoPlayerPlugin.java');
  const exoPluginExists = fs.existsSync(exoPluginPath);

  // Check permissions
  const permissions = [...manifest.matchAll(/<uses-permission android:name="([^"]+)"/g)].map(m => m[1]);
  // Check services
  const services = [...manifest.matchAll(/<service[^>]*android:name="([^"]+)"/g)].map(m => m[1]);
  // Check signing configs
  const hasReleaseSigning = buildGradle.includes('signingConfigs') && buildGradle.includes('release {');

  return {
    permissions,
    services,
    hasForegroundServiceTypeMediaPlayback: manifest.includes('android:foregroundServiceType="mediaPlayback"'),
    hasReleaseSigning,
    serverExists,
    serviceExists,
    dbHelperExists,
    exoPluginExists,
    usesCleartextTraffic: manifest.includes('android:usesCleartextTraffic="true"'),
    hasNetworkSecurityConfig: manifest.includes('android:networkSecurityConfig='),
  };
});

// 4. Test coverage & diagnostics
inspect('testingAudit', () => {
  const testFiles = [];
  function findTests(dir) {
    if (!fs.existsSync(dir)) return;
    for (const f of fs.readdirSync(dir)) {
      const full = path.join(dir, f);
      if (fs.statSync(full).isDirectory()) {
        if (f !== 'node_modules' && f !== '.git' && f !== 'dist') findTests(full);
      } else if (f.includes('test') || f.includes('spec')) {
        testFiles.push(path.relative(MOBILE_ROOT, full));
      }
    }
  }
  findTests(MOBILE_ROOT);
  return {
    testFilesFound: testFiles,
  };
});

// 5. Env and Secret Management
inspect('secretAudit', () => {
  const envExamplePath = path.join(MOBILE_ROOT, '.env.example');
  const envPath = path.join(MOBILE_ROOT, '.env');
  const envExample = fs.existsSync(envExamplePath) ? fs.readFileSync(envExamplePath, 'utf8') : null;
  const env = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : null;

  // Search for hardcoded keys in src
  const suspiciousTokens = [];
  function searchHardcoded(dir) {
    if (!fs.existsSync(dir)) return;
    for (const f of fs.readdirSync(dir)) {
      const full = path.join(dir, f);
      if (fs.statSync(full).isDirectory()) {
        if (f !== 'node_modules' && f !== '.git' && f !== 'dist') searchHardcoded(full);
      } else if (f.endsWith('.ts') || f.endsWith('.tsx') || f.endsWith('.java')) {
        const content = fs.readFileSync(full, 'utf8');
        if (content.includes('eyJhbGciOi') || content.includes('sbp_') || content.includes('sk_live_')) {
          suspiciousTokens.push({ file: path.relative(MOBILE_ROOT, full), pattern: 'JWT or API Key' });
        }
      }
    }
  }
  searchHardcoded(path.join(MOBILE_ROOT, 'src'));

  return {
    hasEnvExample: !!envExample,
    hasEnv: !!env,
    suspiciousHardcodedTokens: suspiciousTokens,
  };
});

// 6. Audio Engine, Quality, Codec & Atmos
inspect('audioEngineAudit', () => {
  const enginePath = path.join(MOBILE_ROOT, 'src/audio/AudioEngine.ts');
  const content = fs.readFileSync(enginePath, 'utf8');

  return {
    hasNativeExoPlayerIntegration: content.includes('NativeExoPlayer'),
    hasAtmosCheck: content.includes('checkAtmosSupport'),
    hasSpatializer: fs.readFileSync(path.join(MOBILE_ROOT, 'android/app/src/main/java/com/aura/app/AuraExoPlayerPlugin.java'), 'utf8').includes('Spatializer'),
    hasPcmDecoder: content.includes('pcmDecoderService'),
    hasAdaptiveStreaming: content.includes('evaluateAdaptiveTier'),
  };
});

fs.writeFileSync('C:/Users/benos/Desktop/AURA/scripts/audit-output.json', JSON.stringify(results, null, 2), 'utf8');
console.log('Inspection complete. Results written to scripts/audit-output.json');
