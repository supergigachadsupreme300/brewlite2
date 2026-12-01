// API performance test for BrewLite
// Usage: node scripts/api-perf-test.js [baseUrl] [iterations]
// Default baseUrl: https://brewlite2.duckdns.org, iterations: 10
// Checks that every endpoint responds under 500ms.

const baseUrl = process.argv[2] || 'https://brewlite2.duckdns.org';
const iterations = parseInt(process.argv[3]) || 10;
const THRESHOLD_MS = 500;

const results = [];

function record(name, times) {
  times.sort((a, b) => a - b);
  const sum = times.reduce((a, b) => a + b, 0);
  const avg = sum / times.length;
  const min = times[0];
  const max = times[times.length - 1];
  const p95 = times[Math.ceil(times.length * 0.95) - 1];
  const pass = max < THRESHOLD_MS;
  results.push({ name, min, avg: Math.round(avg), max, p95, pass });
  console.log(
    `${pass ? 'PASS' : 'FAIL'} ${name.padEnd(40)} min=${min}ms avg=${Math.round(avg)}ms max=${max}ms p95=${p95}ms`
  );
}

async function timeFetch(name, fn) {
  const times = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    try {
      await fn();
    } catch (e) {
      console.error(`  Error in ${name}: ${e.message}`);
    }
    times.push(Math.round(performance.now() - start));
  }
  record(name, times);
}

async function main() {
  console.log(`\nBrewLite API Performance Test`);
  console.log(`Base URL: ${baseUrl}`);
  console.log(`Iterations: ${iterations}`);
  console.log(`Threshold: ${THRESHOLD_MS}ms\n`);

  // 1. Health check
  await timeFetch('GET /health', async () => {
    const r = await fetch(`${baseUrl}/health`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  });

  // 2. Register + login to get token
  const email = `perf-${Date.now()}@example.com`;
  const regRes = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Perf User', email, password: 'secret1234' }),
  });
  const regData = await regRes.json();
  const token = regData.accessToken;
  if (!token) throw new Error('Failed to register');

  const authHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  // 3. GET /products (menu)
  await timeFetch('GET /products', async () => {
    const r = await fetch(`${baseUrl}/products`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  });

  // 4. GET /products/:id (product detail)
  await timeFetch('GET /products/:id', async () => {
    const r = await fetch(`${baseUrl}/products/prod-001`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  });

  // 5. GET /auth/me
  await timeFetch('GET /auth/me', async () => {
    const r = await fetch(`${baseUrl}/auth/me`, { headers: authHeaders });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  });

  // 6. GET /auth/loyalty
  await timeFetch('GET /auth/loyalty', async () => {
    const r = await fetch(`${baseUrl}/auth/loyalty`, { headers: authHeaders });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  });

  // 7. POST /orders (create order)
  let orderId = null;
  await timeFetch('POST /orders', async () => {
    const r = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        customerName: 'Perf Customer',
        customerPhone: '0901234567',
        pickupType: 'TAKEAWAY',
        paymentMethod: 'MOMO',
        items: [{ productId: 'prod-001', quantity: 1, size: 'M' }],
      }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    orderId = data.id;
  });

  // 8. GET /orders/mine (order history)
  await timeFetch('GET /orders/mine', async () => {
    const r = await fetch(`${baseUrl}/orders/mine`, { headers: authHeaders });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  });

  // 9. GET /orders/:id
  if (orderId) {
    await timeFetch('GET /orders/:id', async () => {
      const r = await fetch(`${baseUrl}/orders/${orderId}`, { headers: authHeaders });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
    });
  }

  // 10. POST /payments (create a fresh order each iteration)
  await timeFetch('POST /payments', async () => {
    const orderRes = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        customerName: 'Perf Customer',
        customerPhone: '0901234567',
        pickupType: 'TAKEAWAY',
        paymentMethod: 'MOMO',
        items: [{ productId: 'prod-001', quantity: 1, size: 'M' }],
      }),
    });
    const orderData = await orderRes.json();
    const r = await fetch(`${baseUrl}/payments`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        orderId: orderData.id,
        method: 'MOMO',
        idempotencyKey: `perf-key-${Date.now()}-${Math.random()}`,
        mockOutcome: 'SUCCESS',
      }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  });

  // Summary
  console.log('\n--- Summary ---');
  const failed = results.filter((r) => !r.pass);
  console.log(`Total endpoints: ${results.length}`);
  console.log(`Passed: ${results.length - failed.length}`);
  console.log(`Failed: ${failed.length}`);
  if (failed.length > 0) {
    console.log('\nFailed endpoints:');
    failed.forEach((r) => console.log(`  - ${r.name} (max ${r.max}ms)`));
    process.exit(1);
  } else {
    console.log('\nAll endpoints respond under 500ms.');
    process.exit(0);
  }
}

main().catch((e) => {
  console.error('Fatal error:', e);
  process.exit(1);
});