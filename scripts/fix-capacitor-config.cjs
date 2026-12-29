const fs = require('fs');
const path = require('path');

const target = path.resolve(__dirname, '..', '..', 'AURA-Mobile', 'capacitor.config.ts');
let content = fs.readFileSync(target, 'utf8');
content = content.replace(/appId:\s*['"][^'"]+['"]/, "appId: 'com.aura.app'");
fs.writeFileSync(target, content, 'utf8');
console.log('✓ Configured appId in capacitor.config.ts');
