/**
 * AURA — Standalone Desktop Bundle Readiness Test
 *
 * Verifies that the bundled Node runtime and backend server in `src-tauri/resources`
 * are 100% operational, self-contained, and pass health checks without relying
 * on any external or system-installed Node runtime.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const TAURI_DIR = path.join(ROOT_DIR, 'src-tauri');
const RESOURCES_DIR = path.join(TAURI_DIR, 'resources');

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    process.exit(1);
  }
  console.log(`✓ ${message}`);
}

async function verifyBundleConfig() {
  console.log('\n--- 1. Verifying Tauri Bundle Configuration ---');
  const tauriConfPath = path.join(TAURI_DIR, 'tauri.conf.json');
  assert(fs.existsSync(tauriConfPath), 'tauri.conf.json exists');

  const conf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
  assert(
    conf.build && conf.build.beforeBuildCommand === 'npm run build:all',
    'beforeBuildCommand is configured to npm run build:all'
  );
  assert(
    conf.bundle && Array.isArray(conf.bundle.resources) && conf.bundle.resources.includes('resources/**/*'),
    'bundle.resources includes "resources/**/*"'
  );

  console.log('\n--- 2. Verifying Root package.json Scripts ---');
  const pkgPath = path.join(ROOT_DIR, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  assert(pkg.scripts['build:backend'] !== undefined, 'build:backend script is defined');
  assert(pkg.scripts['prepare:bundle'] !== undefined, 'prepare:bundle script is defined');
  assert(pkg.scripts['build:all'] !== undefined, 'build:all script is defined');
}

async function verifyStagedFiles() {
  console.log('\n--- 3. Verifying Staged Standalone Files ---');
  const nodeExe = path.join(RESOURCES_DIR, 'node', 'node.exe');
  assert(fs.existsSync(nodeExe), `Bundled node executable exists at ${nodeExe}`);
  assert(fs.statSync(nodeExe).size > 20 * 1024 * 1024, `node.exe is a valid binary (>20MB)`);

  const serverJs = path.join(RESOURCES_DIR, 'backend', 'dist', 'server.js');
  assert(fs.existsSync(serverJs), `Bundled server.js exists at ${serverJs}`);

  const backendPkg = path.join(RESOURCES_DIR, 'backend', 'package.json');
  assert(fs.existsSync(backendPkg), `Bundled backend package.json exists`);

  const schemaPrisma = path.join(RESOURCES_DIR, 'backend', 'prisma', 'schema.prisma');
  assert(fs.existsSync(schemaPrisma), `Bundled prisma schema exists`);

  const devDb = path.join(RESOURCES_DIR, 'backend', 'prisma', 'dev.db');
  assert(fs.existsSync(devDb), `Bundled SQLite dev.db template exists`);

  const nodeModules = path.join(RESOURCES_DIR, 'backend', 'node_modules');
  assert(fs.existsSync(nodeModules), `Bundled node_modules directory exists`);
}

function checkEndpoint(port, pathName) {
  return new Promise((resolve, reject) => {
    const req = http.get({
      hostname: '127.0.0.1',
      port: port,
      path: pathName,
      timeout: 3000
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        resolve({ statusCode: res.statusCode, body });
      });
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
  });
}

async function testBundledServerExecution() {
  console.log('\n--- 4. Testing Bundled Runtime Execution & Health Endpoint ---');
  const testPort = 49123;
  const nodeExe = path.join(RESOURCES_DIR, 'node', 'node.exe');
  const serverJs = path.join(RESOURCES_DIR, 'backend', 'dist', 'server.js');
  const workingDir = path.join(RESOURCES_DIR, 'backend');

  console.log(`Spawning ${nodeExe} ${serverJs} on port ${testPort}...`);
  const child = spawn(nodeExe, [serverJs], {
    cwd: workingDir,
    env: {
      ...process.env,
      PORT: String(testPort),
      NODE_ENV: 'production',
      DATABASE_URL: `file:${path.join(workingDir, 'prisma', 'dev.db')}`
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let serverStarted = false;

  child.stdout.on('data', (d) => {
    const str = d.toString();
    if (str.includes(String(testPort)) || str.includes('online') || str.includes('running')) {
      serverStarted = true;
    }
  });

  child.stderr.on('data', (d) => {
    console.error(`[Bundled Server Stderr]: ${d.toString()}`);
  });

  try {
    // Poll the health endpoint for up to 10 seconds
    let ready = false;
    let res = null;
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 500));
      try {
        res = await checkEndpoint(testPort, '/api/v1/health');
        if (res.statusCode === 200) {
          ready = true;
          break;
        }
      } catch (err) {
        // Not ready yet
      }
    }

    assert(ready, `Bundled server responded on port ${testPort}`);
    console.log(`HTTP Response status: ${res.statusCode}`);
    console.log(`HTTP Response body: ${res.body}`);
    const json = JSON.parse(res.body);
    assert(json.status === 'ok', 'Health check returned { status: "ok" }');
    console.log('✓ Embedded server verified fully functional!');
  } finally {
    console.log('Terminating test server process...');
    child.kill('SIGTERM');
    await new Promise(r => setTimeout(r, 500));
    try {
      child.kill('SIGKILL');
    } catch (_) {}
  }
}

async function run() {
  console.log('===============================================================');
  console.log('  AURA STANDALONE DESKTOP BUNDLE READINESS VERIFICATION');
  console.log('===============================================================');
  await verifyBundleConfig();
  await verifyStagedFiles();
  await testBundledServerExecution();
  console.log('\n===============================================================');
  console.log('  ALL CHECKS PASSED: PRIORITY 0 COMPLETED SUCCESSFULLY!  ');
  console.log('===============================================================');
}

run().catch((err) => {
  console.error('\n❌ Readiness test error:', err);
  process.exit(1);
});
