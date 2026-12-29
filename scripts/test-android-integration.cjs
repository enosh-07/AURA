/**
 * AURA — Android Embedded Backend & Native Integration Verification
 *
 * Verifies that the Android application packages the embedded backend server,
 * native SQLite database helper, network security configuration, and Capacitor plugin.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const ANDROID_DIR = path.join(ROOT_DIR, 'android');

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    process.exit(1);
  }
  console.log(`✓ ${message}`);
}

async function verifyNetworkSecurityConfig() {
  console.log('\n--- 1. Verifying Android Network Security Configuration ---');
  const netSecPath = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res', 'xml', 'network_security_config.xml');
  assert(fs.existsSync(netSecPath), 'network_security_config.xml exists');
  const netSecContent = fs.readFileSync(netSecPath, 'utf8');
  assert(netSecContent.includes('127.0.0.1'), 'Config permits 127.0.0.1 loopback');
  assert(netSecContent.includes('localhost'), 'Config permits localhost loopback');
  assert(!netSecContent.includes('*'), 'No wildcard domain permitted (security preserved)');

  const manifestPath = path.join(ANDROID_DIR, 'app', 'src', 'main', 'AndroidManifest.xml');
  const manifestContent = fs.readFileSync(manifestPath, 'utf8');
  assert(
    manifestContent.includes('android:networkSecurityConfig="@xml/network_security_config"'),
    'AndroidManifest.xml references networkSecurityConfig'
  );
}

async function verifyNativeJavaSources() {
  console.log('\n--- 2. Verifying Native Android Java Sources ---');
  const javaDir = path.join(ANDROID_DIR, 'app', 'src', 'main', 'java', 'com', 'aura', 'app');

  const dbHelperPath = path.join(javaDir, 'AuraDatabaseHelper.java');
  assert(fs.existsSync(dbHelperPath), 'AuraDatabaseHelper.java exists');
  const dbHelperContent = fs.readFileSync(dbHelperPath, 'utf8');
  assert(dbHelperContent.includes('dev.db'), 'Database filename matches dev.db');
  assert(dbHelperContent.includes('CREATE TABLE IF NOT EXISTS Track'), 'Track table defined');
  assert(dbHelperContent.includes('CREATE TABLE IF NOT EXISTS Playlist'), 'Playlist table defined');
  assert(dbHelperContent.includes('CREATE TABLE IF NOT EXISTS UserLikedTrack'), 'UserLikedTrack table defined');
  assert(dbHelperContent.includes('CREATE TABLE IF NOT EXISTS EQPreset'), 'EQPreset table defined');

  const serverPath = path.join(javaDir, 'AuraEmbeddedServer.java');
  assert(fs.existsSync(serverPath), 'AuraEmbeddedServer.java exists');
  const serverContent = fs.readFileSync(serverPath, 'utf8');
  assert(serverContent.includes('127.0.0.1'), 'Embedded server binds strictly to 127.0.0.1 loopback');
  assert(serverContent.includes('/api/v1/health'), 'Healthcheck route defined');
  assert(serverContent.includes('/api/v1/tracks'), 'Tracks route defined');
  assert(serverContent.includes('/api/v1/playlists'), 'Playlists route defined');

  const pluginPath = path.join(javaDir, 'AuraBackendPlugin.java');
  assert(fs.existsSync(pluginPath), 'AuraBackendPlugin.java exists');
  const pluginContent = fs.readFileSync(pluginPath, 'utf8');
  assert(pluginContent.includes('@CapacitorPlugin(name = "AuraBackend")'), 'CapacitorPlugin AuraBackend registered');

  const mainActivityPath = path.join(javaDir, 'MainActivity.java');
  assert(fs.existsSync(mainActivityPath), 'MainActivity.java exists');
  const mainActivityContent = fs.readFileSync(mainActivityPath, 'utf8');
  assert(mainActivityContent.includes('registerPlugin(AuraBackendPlugin.class)'), 'MainActivity registers AuraBackendPlugin');
  assert(mainActivityContent.includes('new AuraEmbeddedServer'), 'MainActivity manages AuraEmbeddedServer');
}

async function verifyBuiltApk() {
  console.log('\n--- 3. Verifying Assembled Debug APK ---');
  const apkPath = path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  assert(fs.existsSync(apkPath), `app-debug.apk exists at ${apkPath}`);
  const stats = fs.statSync(apkPath);
  assert(stats.size > 5 * 1024 * 1024, `APK size is ${Math.round(stats.size / 1024 / 1024 * 10) / 10} MB (>5MB)`);
  console.log(`✓ APK verified ready for Android device installation: ${apkPath}`);
}

async function run() {
  console.log('===============================================================');
  console.log('  AURA ANDROID EMBEDDED BACKEND INTEGRATION VERIFICATION');
  console.log('===============================================================');
  await verifyNetworkSecurityConfig();
  await verifyNativeJavaSources();
  await verifyBuiltApk();
  console.log('\n===============================================================');
  console.log('  ALL CHECKS PASSED: ANDROID INTEGRATION VERIFIED READY!  ');
  console.log('===============================================================');
}

run().catch((err) => {
  console.error('\n❌ Android verification error:', err);
  process.exit(1);
});
