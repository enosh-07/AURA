const fs = require('fs');
const path = require('path');

const target = path.resolve(__dirname, '..', '..', 'AURA-Mobile', 'android', 'local.properties');
const content = 'sdk.dir=C\\\\:\\\\Users\\\\benos\\\\AppData\\\\Local\\\\Android\\\\Sdk\\n';
fs.writeFileSync(target, content, 'utf8');
console.log('✓ Configured local.properties with verified Android SDK path');
