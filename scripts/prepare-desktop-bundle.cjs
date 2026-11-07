/**
 * AURA — Desktop Bundle Staging Script
 *
 * Prepares the embedded Node.js backend runtime, database template,
 * and production dependencies inside `src-tauri/resources/` so that
 * the Tauri desktop application is 100% standalone and self-contained
 * on user machines without requiring Node.js in host PATH.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const TAURI_DIR = path.join(ROOT_DIR, 'src-tauri');
const RESOURCES_DIR = path.join(TAURI_DIR, 'resources');

function log(msg) {
  console.log(`[AURA Desktop Staging] ${msg}`);
}

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

async function prepareBundle() {
  log('Starting desktop standalone bundle preparation...');

  // 1. Build backend TypeScript into backend/dist
  log('Compiling backend TypeScript (tsc)...');
  try {
    execSync('npm --prefix backend run build', { cwd: ROOT_DIR, stdio: 'inherit' });
    log('✓ Backend compilation successful.');
  } catch (err) {
    console.error('Failed to compile backend:', err);
    process.exit(1);
  }

  // 2. Ensure resources directories exist
  const nodeDestDir = path.join(RESOURCES_DIR, 'node');
  const backendDestDir = path.join(RESOURCES_DIR, 'backend');
  const distDestDir = path.join(backendDestDir, 'dist');
  const prismaDestDir = path.join(backendDestDir, 'prisma');

  fs.mkdirSync(nodeDestDir, { recursive: true });
  fs.mkdirSync(distDestDir, { recursive: true });
  fs.mkdirSync(prismaDestDir, { recursive: true });

  // 3. Stage Node.js executable
  const nodeSrc = process.execPath;
  const nodeDest = path.join(nodeDestDir, path.basename(nodeSrc));
  if (!fs.existsSync(nodeDest) || fs.statSync(nodeDest).size !== fs.statSync(nodeSrc).size) {
    log(`Copying standalone Node runtime from ${nodeSrc} -> ${nodeDest}...`);
    fs.copyFileSync(nodeSrc, nodeDest);
  } else {
    log(`✓ Standalone Node runtime already staged (${nodeDest}).`);
  }

  // 4. Stage compiled backend distribution
  const distSrc = path.join(BACKEND_DIR, 'dist');
  log(`Staging compiled backend dist -> ${distDestDir}...`);
  copyDirRecursive(distSrc, distDestDir);
  log('✓ Backend distribution staged.');

  // 5. Stage backend package.json
  const pkgSrc = path.join(BACKEND_DIR, 'package.json');
  const pkgDest = path.join(backendDestDir, 'package.json');
  fs.copyFileSync(pkgSrc, pkgDest);
  log('✓ backend/package.json staged.');

  // 6. Stage template SQLite database & schema
  const dbSrc = path.join(BACKEND_DIR, 'prisma', 'dev.db');
  const dbDest = path.join(prismaDestDir, 'dev.db');
  if (fs.existsSync(dbSrc)) {
    fs.copyFileSync(dbSrc, dbDest);
    log(`✓ Template user database staged (${dbDest}).`);
  } else {
    log('⚠️  backend/prisma/dev.db not found. Creating empty database placeholder...');
    fs.writeFileSync(dbDest, '');
  }

  const schemaSrc = path.join(BACKEND_DIR, 'prisma', 'schema.prisma');
  const schemaDest = path.join(prismaDestDir, 'schema.prisma');
  if (fs.existsSync(schemaSrc)) {
    fs.copyFileSync(schemaSrc, schemaDest);
    log('✓ schema.prisma staged.');
  }

  // 7. Stage backend node_modules via directory junction (Windows) or symlink
  const nodeModulesSrc = path.join(BACKEND_DIR, 'node_modules');
  const nodeModulesDest = path.join(backendDestDir, 'node_modules');

  if (!fs.existsSync(nodeModulesDest)) {
    log(`Creating junction for backend node_modules -> ${nodeModulesDest}...`);
    try {
      fs.symlinkSync(nodeModulesSrc, nodeModulesDest, 'junction');
      log('✓ Directory junction created for backend node_modules.');
    } catch (symlinkErr) {
      log(`⚠️  Could not create junction (${symlinkErr.message}), falling back to direct copy...`);
      copyDirRecursive(nodeModulesSrc, nodeModulesDest);
      log('✓ node_modules copied.');
    }
  } else {
    log('✓ backend node_modules already staged.');
  }

  log('====================================================');
  log('SUCCESS: Desktop standalone resources staged ready for Tauri bundle!');
  log(`Target location: ${RESOURCES_DIR}`);
  log('====================================================');
}

prepareBundle().catch((err) => {
  console.error('[AURA Desktop Staging Error]:', err);
  process.exit(1);
});
