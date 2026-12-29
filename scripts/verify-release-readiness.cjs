/**
 * AURA — Release Readiness Verification Script
 *
 * Verifies the integrity and security of both AURA Desktop and AURA Android
 * prior to git commits and automated CI/CD releases.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const DESKTOP_DIR = path.join(ROOT_DIR, 'desktop');
const ANDROID_DIR = path.join(ROOT_DIR, 'android');

let errors = 0;

function pass(msg) {
  console.log(`\x1b[32m[PASS]\x1b[0m ${msg}`);
}

function fail(msg) {
  console.error(`\x1b[31m[FAIL]\x1b[0m ${msg}`);
  errors++;
}

console.log('========================================================');
console.log('   AURA — Release Readiness & Security Verification');
console.log('========================================================\n');

// 1. Verify Desktop Application Integrity
console.log('[1/4] Verifying AURA Desktop...');
const desktopChecks = [
  path.join(DESKTOP_DIR, 'package.json'),
  path.join(DESKTOP_DIR, 'src', 'App.tsx'),
  path.join(DESKTOP_DIR, 'src', 'main.tsx'),
  path.join(DESKTOP_DIR, 'src-tauri', 'Cargo.toml'),
  path.join(DESKTOP_DIR, 'src-tauri', 'tauri.conf.json'),
  path.join(DESKTOP_DIR, 'src-tauri', 'src', 'lib.rs'),
  path.join(DESKTOP_DIR, 'backend', 'package.json'),
  path.join(DESKTOP_DIR, 'backend', 'prisma', 'schema.prisma'),
  path.join(DESKTOP_DIR, 'scripts', 'prepare-desktop-bundle.cjs'),
];

for (const p of desktopChecks) {
  if (fs.existsSync(p)) {
    pass(`Desktop file exists: ${path.relative(ROOT_DIR, p)}`);
  } else {
    fail(`Missing Desktop file: ${path.relative(ROOT_DIR, p)}`);
  }
}

// 2. Verify Android Application & Media3 ExoPlayer
console.log('\n[2/4] Verifying AURA Android & AndroidX Media3 ExoPlayer...');
const androidChecks = [
  path.join(ANDROID_DIR, 'package.json'),
  path.join(ANDROID_DIR, 'capacitor.config.ts'),
  path.join(ANDROID_DIR, 'src', 'platform', 'nativeExoPlayer.ts'),
  path.join(ANDROID_DIR, 'src', 'platform', 'nativeAudioInterruption.ts'),
  path.join(ANDROID_DIR, 'android', 'build.gradle'),
  path.join(ANDROID_DIR, 'android', 'gradlew.bat'),
  path.join(ANDROID_DIR, 'android', 'app', 'build.gradle'),
  path.join(ANDROID_DIR, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'),
  path.join(ANDROID_DIR, 'android', 'app', 'src', 'main', 'java', 'com', 'aura', 'app', 'AuraExoPlayerPlugin.java'),
  path.join(ANDROID_DIR, 'android', 'app', 'src', 'main', 'java', 'com', 'aura', 'app', 'AuraPlaybackService.java'),
  path.join(ANDROID_DIR, 'android', 'app', 'src', 'main', 'java', 'com', 'aura', 'app', 'AuraEmbeddedServer.java'),
  path.join(ANDROID_DIR, 'android', 'app', 'src', 'main', 'java', 'com', 'aura', 'app', 'MainActivity.java'),
];

for (const p of androidChecks) {
  if (fs.existsSync(p)) {
    pass(`Android file exists: ${path.relative(ROOT_DIR, p)}`);
  } else {
    fail(`Missing Android file: ${path.relative(ROOT_DIR, p)}`);
  }
}

// 3. Verify Security & Absence of Committed Secrets
console.log('\n[3/4] Verifying Confidentiality & Absence of Secret Files...');
const forbiddenFiles = [
  path.join(ROOT_DIR, '.env'),
  path.join(ROOT_DIR, '.env.local'),
  path.join(DESKTOP_DIR, '.env'),
  path.join(DESKTOP_DIR, '.env.local'),
  path.join(DESKTOP_DIR, 'backend', '.env'),
  path.join(DESKTOP_DIR, 'backend', '.env.local'),
  path.join(ANDROID_DIR, '.env'),
  path.join(ANDROID_DIR, '.env.local'),
  path.join(DESKTOP_DIR, 'backend', 'prisma', 'dev.db'),
];

for (const p of forbiddenFiles) {
  const relPath = path.relative(ROOT_DIR, p).replace(/\\/g, '/');
  let isTrackedByGit = false;
  try {
    const gitOut = execSync(`git ls-files "${relPath}"`, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trim();
    if (gitOut.length > 0) isTrackedByGit = true;
  } catch {}

  if (isTrackedByGit) {
    fail(`SECURITY VIOLATION: Secret or local database file committed/tracked in git: ${relPath}`);
  } else if (process.env.CI && fs.existsSync(p)) {
    fail(`SECURITY VIOLATION: Secret file detected in clean CI environment: ${relPath}`);
  } else {
    pass(`Clean: ${relPath} is absent from git tracking.`);
  }
}

// 4. Verify Safe Templates & Documentation
console.log('\n[4/4] Verifying Templates & Documentation...');
const requiredDocs = [
  path.join(ROOT_DIR, '.gitignore'),
  path.join(ROOT_DIR, '.gitattributes'),
  path.join(ROOT_DIR, '.env.example'),
  path.join(ROOT_DIR, 'README.md'),
  path.join(ROOT_DIR, '.github', 'workflows', 'release.yml'),
  path.join(ROOT_DIR, 'docs', 'ARCHITECTURE.md'),
  path.join(ROOT_DIR, 'docs', 'DESKTOP_SETUP.md'),
  path.join(ROOT_DIR, 'docs', 'ANDROID_SETUP.md'),
];

for (const p of requiredDocs) {
  if (fs.existsSync(p)) {
    pass(`Documentation exists: ${path.relative(ROOT_DIR, p)}`);
  } else {
    fail(`Missing documentation file: ${path.relative(ROOT_DIR, p)}`);
  }
}

console.log('\n========================================================');
if (errors === 0) {
  console.log('\x1b[32m[SUCCESS] All release readiness checks passed! Repository is clean.\x1b[0m');
  process.exit(0);
} else {
  console.error(`\x1b[31m[FAILED] Verification completed with ${errors} error(s).\x1b[0m`);
  process.exit(1);
}
