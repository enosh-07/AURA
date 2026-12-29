const fs = require('fs');
const path = require('path');

const MOBILE_DIR = path.resolve(__dirname, '..', '..', 'AURA-Mobile');
const PKG_PATH = path.join(MOBILE_DIR, 'package.json');

const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));

pkg.name = 'aura-mobile';
pkg.description = 'AURA Mobile — Official Android Music Player Application';

// Configure mobile scripts
pkg.scripts = {
  "mobile:dev": "vite",
  "mobile:build": "tsc && vite build",
  "mobile:sync": "npm run mobile:build && npx cap sync android",
  "mobile:open": "npx cap open android",
  "mobile:run": "npm run mobile:build && npx cap run android",
  "mobile:apk:debug": "cd android && gradlew assembleDebug && cd ..",
  "mobile:apk:release": "cd android && gradlew assembleRelease && cd ..",
  "mobile:test": "tsc --noEmit",
  "dev": "vite",
  "build": "tsc && vite build",
  "preview": "vite preview",
  "cap:sync": "npm run mobile:sync",
  "cap:android": "npx cap open android",
  "cap:run:android": "npx cap run android"
};

fs.writeFileSync(PKG_PATH, JSON.stringify(pkg, null, 2), 'utf8');
console.log('✓ Successfully configured AURA-Mobile package.json with independent mobile workflows.');
