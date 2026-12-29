const fs = require('fs');
const path = require('path');

const MOBILE_DIR = path.resolve(__dirname, '..', '..', 'AURA-Mobile');

// 1. Update AndroidManifest.xml
const manifestPath = path.join(MOBILE_DIR, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');

if (!manifest.includes('android:usesCleartextTraffic="true"')) {
  manifest = manifest.replace(
    '<application',
    '<application\n        android:usesCleartextTraffic="true"'
  );
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('✓ Added android:usesCleartextTraffic="true" to AndroidManifest.xml');
} else {
  console.log('✓ AndroidManifest.xml already has android:usesCleartextTraffic="true"');
}

// 2. Update capacitor.config.ts
const capConfigPath = path.join(MOBILE_DIR, 'capacitor.config.ts');
let capConfig = fs.readFileSync(capConfigPath, 'utf8');

// Replace server block to permit clean local loopback HTTP
capConfig = capConfig.replace(
  /server:\s*\{[\s\S]*?\},/,
  `server: {
    androidScheme: 'http',
    cleartext: true,
    hostname: 'localhost',
  },`
);

// Ensure allowMixedContent is true in android config
capConfig = capConfig.replace(
  /allowMixedContent:\s*false/,
  'allowMixedContent: true'
);

fs.writeFileSync(capConfigPath, capConfig, 'utf8');
console.log('✓ Updated capacitor.config.ts with androidScheme: http and cleartext: true');
