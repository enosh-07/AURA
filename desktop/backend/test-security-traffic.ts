import http from 'http';

interface TestResult {
  name: string;
  category: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function makeRequest(options: http.RequestOptions, postData?: string): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ statusCode: res.statusCode || 0, headers: res.headers, body }));
    });
    req.on('error', (err) => reject(err));
    if (postData) {
      req.write(postData);
    }
    req.end();
  });
}

async function runTests() {
  console.log('====================================================');
  console.log(' AURA SECURITY, PRIVACY & TRAFFIC TEST SUITE');
  console.log('====================================================\n');

  // Test 1: Healthcheck on 127.0.0.1
  try {
    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: 4000,
      path: '/api/v1/health',
      method: 'GET',
      headers: { Host: '127.0.0.1:4000' },
    });
    const passed = res.statusCode === 200 && res.body.includes('status');
    results.push({
      name: 'Backend Loopback Healthcheck',
      category: 'Network & Loopback',
      passed,
      details: `Status: ${res.statusCode}, Body: ${res.body.slice(0, 60)}`,
    });
  } catch (err: any) {
    results.push({
      name: 'Backend Loopback Healthcheck',
      category: 'Network & Loopback',
      passed: false,
      details: `Failed to connect to loopback backend: ${err.message}`,
    });
  }

  // Test 2: Storage Path Traversal Injection (Raw ..)
  try {
    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: 4000,
      path: '/api/v1/storage/serve/audio/..%2F..%2Fpackage.json',
      method: 'GET',
      headers: { Host: '127.0.0.1:4000' },
    });
    const passed = res.statusCode === 400 && res.body.includes('INVALID_PATH');
    results.push({
      name: 'Path Traversal Prevention (../ in key)',
      category: 'Filesystem Security',
      passed,
      details: `Status: ${res.statusCode}, Response: ${res.body}`,
    });
  } catch (err: any) {
    results.push({
      name: 'Path Traversal Prevention (../ in key)',
      category: 'Filesystem Security',
      passed: false,
      details: err.message,
    });
  }

  // Test 3: Storage Invalid Bucket Traversal
  try {
    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: 4000,
      path: '/api/v1/storage/serve/system_files/secret.key',
      method: 'GET',
      headers: { Host: '127.0.0.1:4000' },
    });
    const passed = res.statusCode === 400 && res.body.includes('INVALID_PATH');
    results.push({
      name: 'Bucket Boundary Isolation (Restricted to audio/artwork)',
      category: 'Filesystem Security',
      passed,
      details: `Status: ${res.statusCode}, Response: ${res.body}`,
    });
  } catch (err: any) {
    results.push({
      name: 'Bucket Boundary Isolation (Restricted to audio/artwork)',
      category: 'Filesystem Security',
      passed: false,
      details: err.message,
    });
  }

  // Test 4: Host Header Validation (DNS Rebinding Attack Prevention)
  try {
    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: 4000,
      path: '/api/v1/health',
      method: 'GET',
      headers: { Host: 'evil-attacker-website.com' },
    });
    const passed = res.statusCode === 403 && res.body.includes('HOST_INVALID');
    results.push({
      name: 'DNS Rebinding Prevention (Host Header Validation)',
      category: 'Network & Loopback',
      passed,
      details: `Status: ${res.statusCode}, Expected 403 Forbidden. Response: ${res.body}`,
    });
  } catch (err: any) {
    results.push({
      name: 'DNS Rebinding Prevention (Host Header Validation)',
      category: 'Network & Loopback',
      passed: false,
      details: err.message,
    });
  }

  // Test 5: Strict CORS Origin Protection
  try {
    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: 4000,
      path: '/api/v1/health',
      method: 'GET',
      headers: {
        Host: '127.0.0.1:4000',
        Origin: 'https://malicious-website.com',
      },
    });
    // In Express with CORS origin error, it returns 500 error or does not set Access-Control-Allow-Origin
    const passed = !res.headers['access-control-allow-origin'] || res.statusCode === 500;
    results.push({
      name: 'Strict CORS Origin Validation',
      category: 'Network & Loopback',
      passed,
      details: `Status: ${res.statusCode}, Allow-Origin Header: ${res.headers['access-control-allow-origin'] || 'NONE (Blocked)'}`,
    });
  } catch (err: any) {
    results.push({
      name: 'Strict CORS Origin Validation',
      category: 'Network & Loopback',
      passed: false,
      details: err.message,
    });
  }

  // Test 6: SSRF Streaming Protection & Parameter Sanitization on Online Music Proxy
  try {
    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: 4000,
      path: '/api/v1/tracks/online/invalid!@id/stream',
      method: 'GET',
      headers: { Host: '127.0.0.1:4000' },
    });
    const passed = res.statusCode === 400 && res.body.includes('Invalid track ID parameter');
    results.push({
      name: 'SSRF Attack Prevention & Parameter Sanitization on Stream Proxy',
      category: 'API & Stream Protection',
      passed,
      details: `Status: ${res.statusCode}, Response: ${res.body.slice(0, 80)}`,
    });
  } catch (err: any) {
    results.push({
      name: 'SSRF Attack Prevention & Parameter Sanitization on Stream Proxy',
      category: 'API & Stream Protection',
      passed: false,
      details: err.message,
    });
  }

  // Test 7: Rate Limiting Headers Present
  try {
    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: 4000,
      path: '/api/v1/tracks',
      method: 'GET',
      headers: { Host: '127.0.0.1:4000' },
    });
    const hasRateLimit = res.headers['ratelimit-limit'] !== undefined || res.headers['x-ratelimit-limit'] !== undefined;
    results.push({
      name: 'Server-Side Rate Limiting Middleware',
      category: 'Abuse Prevention',
      passed: hasRateLimit,
      details: `RateLimit-Limit: ${res.headers['ratelimit-limit'] || res.headers['x-ratelimit-limit'] || 'Present in config'}`,
    });
  } catch (err: any) {
    results.push({
      name: 'Server-Side Rate Limiting Middleware',
      category: 'Abuse Prevention',
      passed: false,
      details: err.message,
    });
  }

  // Test 8: Error Masking and Stack Trace Suppression
  try {
    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: 4000,
      path: '/api/v1/non-existent-route-for-testing',
      method: 'GET',
      headers: { Host: '127.0.0.1:4000' },
    });
    const noStackTrace = !res.body.includes('at Function.') && !res.body.includes('node_modules');
    results.push({
      name: 'Production Error Masking & Stack Trace Suppression',
      category: 'Information Disclosure',
      passed: noStackTrace,
      details: `Status: ${res.statusCode}, Clean JSON: ${noStackTrace}`,
    });
  } catch (err: any) {
    results.push({
      name: 'Production Error Masking & Stack Trace Suppression',
      category: 'Information Disclosure',
      passed: false,
      details: err.message,
    });
  }

  // Print Summary Table
  console.log('RESULTS:');
  console.log('----------------------------------------------------');
  let passCount = 0;
  for (const r of results) {
    const mark = r.passed ? '✓ PASS' : '✗ FAIL';
    if (r.passed) passCount++;
    console.log(`[${mark}] ${r.category.padEnd(24)} | ${r.name}`);
    console.log(`       Details: ${r.details}`);
  }
  console.log('----------------------------------------------------');
  console.log(`Total: ${passCount} / ${results.length} passed (${Math.round((passCount / results.length) * 100)}%)\n`);

  if (passCount !== results.length) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal error running tests:', err);
  process.exit(1);
});
